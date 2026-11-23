// منصة مقاولون — whether the signed-in visitor's own is what their page shows (PRE-2): an advert they published, or
// their own contractor profile.
//
// The owner's rule (2 Nov 2026): no way to reach the publisher — «مراسلة», a call, WhatsApp — on an advert the visitor
// published themselves, checked by both ids; and, by the owner's answer the same day («Hide on own profile too»), none
// on the visitor's own contractor profile either.
//
// - An advert, or a request: the page cannot hold the second id. The public reads name no publisher (D1), and the
//   publisher's id, or the request's customer's, is never on a card or a page: it is known only to who messages them
//   (27 Oct 2026) or blocks them from that page (M2b; the owner, 5 Nov 2026). So the SERVER compares them: the
//   owner-only read of that advert answers 200 for the visitor's own and 404 for anybody else's, the same 404 as an
//   advert that never existed, so asking it says nothing about whose a stranger's is.
// - A profile: the page already holds the contractor's account id (what «مراسلة» opens a conversation by, W-14c), and
//   the visitor's own is theirs to read (B1, GET /me): the two are compared here. Nothing is published that was not.
//
// Imports no React: `HiddenFromOwner` and its tests read it.
import type { ApiResult } from "@/lib/api/client";

/** What may be the visitor's own: an advert by its id on the new backend (a marketplace listing's, a property's, a
 *  sponsored advert's — an advert's id, never a person's), or a contractor's profile by its account's id. */
export type Owned = { listingId: string } | { propertyId: string } | { adId: string } | { requestId: string } | { accountId: string };

/** The read that answers for `o`: an advert's owner-only read (H4a, the property's, I9 in
 *  `backend/api/src/{listing,property,ad}-routes.ts`), a request's customer's (D10, request-routes.ts: 200 for the
 *  customer's own, 404 for anybody else's; REPORT-BY-CONTENT), or the visitor's own account (B1). */
export function ownerReadPath(o: Owned): string {
  if ("listingId" in o) return `/me/listings/${encodeURIComponent(o.listingId)}`;
  if ("propertyId" in o) return `/me/properties/${encodeURIComponent(o.propertyId)}`;
  if ("adId" in o) return `/me/ads/${encodeURIComponent(o.adId)}`;
  if ("requestId" in o) return `/me/requests/${encodeURIComponent(o.requestId)}`;
  return "/me";
}

/**
 * Whether the answer says `o` is the visitor's own. For an advert, a 200 and nothing else: a 404 is somebody else's.
 * For a profile, a 200 naming that account. A refusal or no answer at all (a lapsed sign-in, `network`) says nothing
 * either way, and the contact stays drawn: a buyer the page cannot tell from the publisher keeps the way to reach
 * them, and on their own advert or profile the visitor's «مراسلة» still answers J2's `self` in the app's words.
 */
export function isOwnersAnswer(r: ApiResult<unknown>, o: Owned): boolean {
  if (!r.ok || r.status !== 200) return false;
  if (!("accountId" in o)) return true;
  return (r.data as { id?: unknown } | null)?.id === o.accountId;
}

/**
 * How long a page holds back what makes no sense on one's own item while the owner-only read has not answered: the app's
 * `kOwnHoldFor` (`mobile-app/lib/ui/widgets/own_hold.dart`), «about the time a good connection takes to answer, and no more». After
 * it the page draws as for a stranger's, and a late «it is yours» hides those controls again. A dead or hanging network must not
 * leave a stranger's advert without its heart for the client's own timeout (the owner's review of 23 Nov 2026).
 */
export const OWN_HOLD_MS = 3000;

/**
 * Starts the hold: `over` is called once, `OWN_HOLD_MS` later, unless the returned stop is called first (the answer is in, or the
 * page is gone: the app's `releaseOwnHold` and `dispose`). The clock is a parameter so a test drives it.
 */
export function startOwnHold(
  over: () => void,
  setTimer: (fn: () => void, ms: number) => unknown = (fn, ms) => setTimeout(fn, ms),
  clearTimer: (timer: unknown) => void = (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
): () => void {
  const timer = setTimer(over, OWN_HOLD_MS);
  return () => clearTimer(timer);
}

/**
 * Whether what a place hides from an item's owner is drawn, given what the owner-only read has answered so far (`answer`: null
 * before the first one, then whether it said the item is the visitor's) and whether the hold has run out (`holdOver`). What does
 * not `waits` (the contact — «مراسلة» on the property, goods and sponsored-advert pages, a profile's contact — and the readiness
 * card and report menu on a project) is drawn until the answer says it is theirs: its owner sees it for one request's time, and a
 * buyer never waits on it («مراسلة» is a buyer's main action: it does not wait for a round trip; the app lane, 23 Nov 2026).
 * What `waits` — on the property, goods and sponsored-advert pages the heart, «إخفاء المحتوى» and the report menu; on a project the
 * bookmark and «إخفاء المحتوى» (the app's `ownHeld`, `OwnHold`; the owner, 23 Nov 2026, pathwalk item 19) — is not drawn for the moment before the answer, and is drawn once the
 * answer says it is NOT theirs, or once the silence has lasted `OWN_HOLD_MS`. The answer is the last word: «yes» hides it again
 * even after the hold. An answer that says nothing (a refusal, no network) is «not theirs» (`isOwnersAnswer`), as the app's
 * `ownsOnServer` reads a failed read.
 */
export function drawsBesideOwner(answer: boolean | null, waits: boolean, holdOver = false): boolean {
  if (answer !== null) return !answer;
  return !waits || holdOver;
}

/**
 * The account id the visitor's own account (B1, GET /me) names, or '' for any answer that is not a 200 with one — a refusal,
 * a lapsed sign-in, no answer at all. What the offer sheet keys its draft by (`quoteDraft|<account>|<project>`): ''
 * keeps no draft, which is the right outcome of every answer that says nothing about who is signed in.
 */
export function signedInAccountId(r: ApiResult<unknown>): string {
  if (!r.ok || r.status !== 200) return "";
  const id = (r.data as { id?: unknown } | null)?.id;
  return typeof id === "string" ? id : "";
}
