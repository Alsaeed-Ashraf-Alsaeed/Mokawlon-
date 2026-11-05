// منصة مقاولون — whose content this is, for a report or a block filed from a page that names nobody (REPORT-BY-CONTENT).
//
// App Store Guideline 1.2 asks for a report and a block on every page that carries what somebody posted. On the new
// backend a property's, a listing's, a sponsored advert's and a request's page carry no account: a card or a detail
// page that published the owner's id would let anyone group every advert by the same advertiser (properties.ts, on
// `owner_id`; request-detail.ts, on `customer_id`, D1's reason). So the client names the CONTENT and the server finds
// its owner, as J2 BY ADVERT does (owner, 27 Oct 2026; core's openThreadByAdvert).
//
// The owner's decisions of 5 November 2026: a report so filed tells the reporter nothing of whom it names; a block so
// made is like any block — «المحظورون» (M1) names the owner, and the blocker holds the account's id to lift it (M3) —
// metered as J2 BY ADVERT is, so nobody maps advertisers at scale (social.ts BLOCK_BY_CONTENT); and a request's customer
// the same as an advertiser.
//
// THE OWNER IS READ FROM WHAT THE CALLER COULD OPEN: each kind's live relation, read as the caller — the board's views
// for adverts, `request_shown` for a request (any project a visitor may open, 0317). A pending, rejected, expired, sold
// or deleted advert, or a hidden owner's, is not there, and is `null` here like an id that names nothing, so neither a
// report nor a block can reach content the caller could not have been looking at, and the two answers cannot tell a
// hidden advert from no advert.
import type { Queryer } from './properties.ts';
import { cutText } from './text.ts';

/**
 * Per kind of content: the report kind it files as (0120's report_targets, whose owner column is the same), the
 * relation its owner is read from, that owner's column, and the text a moderator is shown beside the report — the
 * server's, never the client's, since the client never saw whom it names.
 */
export const BY_CONTENT = {
  property: { reportKind: 'property', from: 'properties_live', owner: 'owner_id', summary: 'title' },
  listing: { reportKind: 'good', from: 'listings_live', owner: 'owner_id', summary: 'title' },
  sponsoredAd: { reportKind: 'sponsoredAd', from: 'sponsored_ads_live', owner: 'publisher_id', summary: 'title' },
  request: { reportKind: 'askedService', from: 'request_shown', owner: 'customer_id', summary: 'details' },
} as const;

export type ContentKind = keyof typeof BY_CONTENT;
export const CONTENT_KINDS = Object.keys(BY_CONTENT) as ContentKind[];
export type ContentRef = { kind: ContentKind; id: string };

/** The summary a moderator reads, cut as O1 cuts the client's (1000). */
const SUMMARY_MAX = 1000;

/** The owner of `ref`, and its summary, read as the caller from the kind's live relation; `null` where it is not there. */
export async function contentOwner(tx: Queryer, ref: ContentRef): Promise<{ ownerId: string; summary: string } | null> {
  const k = BY_CONTENT[ref.kind];
  const { rows: [r] } = await tx.query(`SELECT ${k.owner} AS owner_id, ${k.summary} AS summary FROM ${k.from} WHERE id = $1`, [ref.id]);
  if (!r || r.owner_id === null || r.owner_id === undefined) return null;
  return { ownerId: String(r.owner_id), summary: cutText(String(r.summary ?? ''), SUMMARY_MAX) };
}
