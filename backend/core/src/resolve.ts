// منصة مقاولون — H12: a legacy notification target, turned into a canonical address.
//
// A notification written before the migration carries a `targetType` and a
// `targetId`, and the id is whatever Firestore needed to find the document. The
// inbox is kept — three months of it — so a tap on an old notification has to
// land somewhere, and none of those ids means anything to this API.
//
// ## IT IS A POST, AND THE PLAN SAYS `GET /resolve?type&id`
//
// THREE OF THE SEVEN TARGET SHAPES CONTAIN A PHONE NUMBER, from
// `notification_model.dart:126-171`:
//
//     worker       the contractor's phone, bare:  +9665…
//     good         '{ownerPhone}/{goodDate}'
//     request      '{customerPhone}/{askedServiceDate}'
//     chat         a deterministic thread id
//     sponsoredAd  a Firestore document id
//     property     a Firestore document id
//     listing      a Firestore document id
//
// A querystring is written to an access log exactly as a path is. H3 carries the
// same hazard and keeps its GET, because a listing's legacy address is a PUBLIC
// URL that crawlers and old links still point at — the compatibility is the
// reason, and the exposure is the platform's log rather than anything the
// handler writes. NONE OF THAT APPLIES HERE. This endpoint is called by the app
// when somebody taps their own inbox; no crawler has the address, no old link
// points at it, and there is nothing to be compatible with. So the phone goes in
// a body, which is not logged, and the GET buys nothing to trade for it.
//
// The precedent is in the plan itself: Q2 is `POST /complaints/track
// {caseNumber, phone}` — a lookup, made a POST because its input carries a
// phone. This is the same shape and the same reason. The deviation from §5's
// `GET /resolve?type&id` is deliberate and is the only one in Phase B; it is
// raised for the owner rather than taken silently.
//
// "NOTHING POINTS AT IT" WAS INFERRED FROM THE APP ALONE, and both peers who
// checked went and looked. What they found does not change the decision and does
// change its basis, which is worth more than the conclusion:
//
//  * The webapp DOES have an inbox — `webapp/src/app/me/notifications/page.tsx`
//    with real `<Link href>` anchors — so the premise was not established, only
//    assumed (`mokawlon-3a`).
//  * It does not need this endpoint. The inbox page composes every destination
//    on the server from the row itself — a Firestore row by its target, a row of
//    the new backend by its target's uuid, which the target's own page resolves
//    to its slug (W-2y) — and never asks this endpoint; `/me` is noindexed by its
//    own layout (`mokawlon-e6`).
//  * And the POST body reaches no log here: `logger: false`, the error handler
//    takes `_req` unused, and the miss is one uniform 404 that reflects no input.
//    An access log carries method, path and status — not a body. So this moves
//    the phone OFF the platform log rather than around it (`mokawlon-e6`).
//
// ## AND THAT IS A CONSTRAINT ON DELIVERY, NOT A FACT ABOUT THIS ENDPOINT
//
// The whole argument rests on notifications being RESOLVED by a tap and never
// DELIVERED as a URL. True today. It stops being true the moment a push carries a
// deep link, or an email links straight to a target — either puts the
// phone-bearing `targetId` back into a GET that a platform logs, and a POST
// cannot serve a link, because a link is a GET.
//
// SO IF A DELIVERY PATH EVER NEEDS A URL, THAT URL MUST CARRY A PHONE-FREE TOKEN
// AND NOT THE RAW TARGET. That sentence is the load-bearing one and it is the
// reason this comment is long: the next person to add a deep link will not
// otherwise know they are undoing this. The same note is in
// `webapp/spec/notifications.md` beside the routing table, because that is where
// the rebuild will be read from.
//
// ## AND THE REPLY NEVER ECHOES THE ADDRESS IT WAS GIVEN
//
// Not even in an error. A 404 that repeats `+9665…/2026-01-02` puts the number
// into whatever the client logs, which is the exposure moved rather than closed.
//
// ## `chat` IS REFUSED RATHER THAN HALF-ANSWERED
//
// A thread is party-only. Resolving one on a public endpoint would answer "does
// this conversation exist" to anybody who can guess a deterministic id, and the
// routes that serve a thread are J1-J7, which do not exist yet. An endpoint that
// resolves an address the API cannot then serve is worse than one that says so.
import { type Queryer } from './properties.ts';
import { resolveLegacyWorker } from './legacy-address.ts';

/**
 * The target types this endpoint answers, and where each canonical row lives.
 *
 * `good` RESOLVES THROUGH `listing`. The old `goods` collection was folded into
 * `listings` by the ETL and its legacy addresses were written under the
 * `listing` entity, so a `good` target is a listing target with an older name —
 * `notification_model.dart` says as much where it distinguishes the two.
 *
 * `worker` resolves to a contractor and the others to their own kind. The value
 * on the right is what the reply calls the thing, so a client switches on a word
 * this API defines rather than on the Firestore vocabulary it was handed.
 */
export const TARGETS = {
  worker: { entity: 'worker', kind: 'contractor', view: 'contractor_directory' },
  good: { entity: 'listing', kind: 'listing', view: 'listings_live' },
  listing: { entity: 'listing', kind: 'listing', view: 'listings_live' },
  // Every project a visitor may open, closed and finished ones included (0317): their pages open.
  request: { entity: 'request', kind: 'request', view: 'request_shown' },
  property: { entity: 'property', kind: 'property', view: 'properties_live' },
  sponsoredAd: { entity: 'sponsoredAd', kind: 'ad', view: 'sponsored_ads_live' },
} as const;

export type TargetType = keyof typeof TARGETS;
export const TARGET_TYPES = Object.keys(TARGETS) as TargetType[];

/** Types a notification can carry that this endpoint deliberately does not answer. */
export const REFUSED = ['chat'] as const;

export interface Resolved {
  /** What the thing is, in this API's vocabulary. */
  kind: string;
  id: string;
  slug: string | null;
}

/**
 * H12. One legacy target, resolved to something this API serves.
 *
 * Returns null for every kind of miss — unknown address, resolved-but-gone,
 * resolved-but-no-longer-public — and the caller answers 404 to all of them
 * alike. Distinguishing them would tell an asker which addresses once existed.
 */
export async function resolveTarget(
  db: Queryer, type: TargetType, id: string, caller?: string | null,
): Promise<Resolved | null> {
  const target = TARGETS[type];
  if (target === undefined) return null;

  // A contractor's old address is a bare phone, and since 0582 the database answers it only through the caller's meter
  // (legal issue 31e): `resolveLegacyWorker` throws LegacyAddressLimited past it. Every other entity's old address is
  // `{phone}/{date}` or an id, which a guess does not reach, and is answered by `slug_resolve` as before.
  let entityId: unknown;
  if (target.entity === 'worker') {
    entityId = await resolveLegacyWorker(db, id, caller);
  } else {
    const legacy = await db.query(
      'SELECT slug_resolve($1::notification_target, $2) AS id', [target.entity, id]);
    entityId = legacy.rows[0]?.id;
  }
  if (entityId === null || entityId === undefined) return null;

  // RESOLVED AGAINST THE LIVE VIEW, always. `legacy_slugs` outlives the row it
  // names — that is what it is for — so a hit there says an address once
  // existed, never that the thing is still there or still public. A notification
  // three months old is exactly the case where it is not.
  //
  // The view name is a constant from `TARGETS`, never anything a caller sent, so
  // there is no injection surface in the interpolation.
  const { rows } = await db.query(
    `SELECT id, slug FROM ${target.view} WHERE id = $1::uuid`, [String(entityId)]);
  if (rows.length === 0) return null;

  return {
    kind: target.kind,
    id: String(rows[0].id),
    slug: rows[0].slug === null || rows[0].slug === undefined ? null : String(rows[0].slug),
  };
}

export const RESOLVE_SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string' },
    id: { type: 'string' },
    slug: { type: ['string', 'null'] },
  },
  required: ['kind', 'id'],
} as const;

export const RESOLVE_BODY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    type: { type: 'string', enum: TARGET_TYPES },
    // Long enough for '{phone}/{date}' and a Firestore id, short enough that a
    // caller cannot post a page of text into a lookup.
    id: { type: 'string', minLength: 1, maxLength: 200 },
  },
  required: ['type', 'id'],
} as const;
