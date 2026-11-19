// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A marketplace listing's own page, as both databases give it (6b) — the listing twin of
 * `propertyDetail.ts`, whose header argues the shape.
 *
 * The page took the whole Firestore `Listing`, `ownerPhone` and the review state among
 * it. Core's H3 (`backend/core/src/listing-detail.ts`) has ids for names, no owner and no
 * coordinate. Both map INTO this shape and the page reads nothing else; the key list is
 * pinned, literally, in `listing-detail.test.ts`.
 *
 * ## The card's fields, and the page's
 *
 * Every card field is here under the same name and meaning, so the card's labels
 * (`cardPriceLabel`, `cardMetaLine`, `cardTypeLabel`, `cardOfferLabel`) read a page too —
 * one reading of «السعر عند الطلب», not two.
 *
 * ## What only a Firestore page carries, until the write flip
 *
 *  - `hidden`: why a listing the public cannot see is being shown — to its seller or a
 *    moderator, who follow «عروضي» and the review queue here. Hidden listings are not in
 *    `listings_live`, and until the write flip their current state is Firestore's, so a
 *    public Postgres page is always a live listing and says `null`. `notMoved` is a listing
 *    live on Firestore that Postgres holds no row for yet — approved there after the last
 *    load (`listingPage.ts`). On the new backend's sign-in, the write flip, the seller's own
 *    listing that the board does not show is read as its owner (core's myListing) and says
 *    why too (`ownListingDetail`, PILL-SIBLINGS b).
 *  - `report`: the report menu writes Firestore by document id AND by the seller's LOGIN
 *    number, which a client component then carries into the HTML. The Postgres page has
 *    no such number and must not gain one (as on the property page, `mokawlon-47`), so it
 *    shows no report menu: `null`.
 *  - `advertKey` is the other way round: the listing's id on the new backend, what «مراسلة» opens a conversation by
 *    (J2 by advert, W-14c: the server finds the seller from it), `null` on Firestore. A listing's id, never a person's.
 *  - `advertiserName`: Firestore stored the seller's name on the listing. Postgres serves it
 *    with the detail since S-C3 (core's `sellerName`, the name the seller's public profile
 *    shows; gen4 a8ee3e11), so the «المعلن» line is drawn on both, as the app's
 *    `_sellerLine` draws it; a blank name is no line.
 *  - `advertiserRatings`: the seller's stars under that line (core's `sellerRatings`; the
 *    owner, 14 Nov 2026); null from Firestore, where none come with the listing.
 *  - `advertiserImageUrl`: the seller's photo beside that line, the detail's own copy of it
 *    (core's `sellerImageUrl`, S-C3), `""` for none — and from Firestore, whose page never
 *    published the seller's photo (the property page's rule, propertyDetail.test.ts).
 *
 * ## Absence is `null`, as on the card
 */
import { parseStamp } from "@/lib/models/askedService";
import {
  DEAL_STATUS_LABEL, isLive, isRunEnded, LISTING_STATUS_LABEL, PAUSED_LABEL, RUN_ENDED_LABEL, RUN_ENDED_NOTICE, type Listing,
} from "@/lib/models/listing";
import { cardFromListing, listingCardFromCore, type ListingCardView } from "./listingCard";
import { summaryOf, type RatingSummary } from "@/lib/models/ratings";
import type { ListingDetail as CoreDetail } from "../../../../backend/core/src/listing-detail.ts";

export interface ListingDetailView extends Omit<ListingCardView, "href" | "postedAt" | "coverImage"> {
  /** The page's own path, which is also its canonical URL. */
  canonicalPath: string;
  description: string;
  images: string[];
  model: string | null;
  minOrder: number | null;
  priceNegotiable: boolean;
  vatIncluded: boolean;
  district: string | null;
  // No number, on either build: the page draws no call or WhatsApp (the owner, 10 Nov 2026: «so that the contact should be
  // through the app only»), and «مراسلة» opens by `advertKey`. The app's page never shows or dials the listing's number;
  // its `contactPhone` names the chat party on its Firestore build alone, which the site's page has no «مراسلة» on. The
  // seller's own number stays in the form's model (`Listing.contactPhone`, from core's myListing), as the app's form has it.
  /** Every spec answer, filtered by the catalogue on Postgres; the page walks the catalogue to show them. */
  specs: Record<string, unknown>;
  postedAt: Date | null;
  /** How many have seen it (H8's counter, VIEW-COUNTS); the page draws it above none, as the app's listing page does. */
  views: number;
  /** Why a hidden listing is shown: on Firestore to its seller or a moderator, on the new backend to its seller. */
  hidden: { status: HiddenStatus; reviewNote: string } | null;
  /** Firestore only: what the report menu needs. */
  report: { reportedPhone: string; contentId: string } | null;
  advertiserName: string | null;
  advertiserRatings: RatingSummary | null;
  /** The seller's photo beside «المعلن», `""` for none (listing_page.dart's _sellerLine: the shop's mark then). */
  advertiserImageUrl: string;
  /** Postgres only: the listing's id, what «مراسلة» opens a conversation by (J2 by advert). */
  advertKey: string | null;
}

/**
 * Why a listing the board does not show is not shown, in the seller's label's order (`sellerStatusOf`): the review, the
 * sale, a run that has ended, then the seller's pause — the run before the pause, since the worker's sweep switches an
 * ended listing off too, and it is the run that switching it back on cannot cure (see `sellerStatusOf`). `held` is one
 * none of those explains — approved, on, unsold and in its run, yet off the board: on the new backend, a suspended
 * seller's (`owner_visible`), which no client reads. `notMoved` is the transition's own (`listingPage.ts`).
 */
export type HiddenStatus = "pending" | "rejected" | "sold" | "paused" | "ended" | "held" | "notMoved";

export function whyHidden(l: Listing, now = Date.now()): Exclude<HiddenStatus, "notMoved"> {
  if (l.status === "rejected") return "rejected";
  if (l.status === "pending") return "pending";
  if (l.dealStatus === "sold") return "sold";
  if (isRunEnded(l, now)) return "ended";
  if (!l.isActive) return "paused";
  return "held";
}

/** The seller's pill's ink, the app's (ListingStatusPill): accent, #B8860B, #B3261E, and the secondary text colour. */
export type OwnerPillTone = "accent" | "amber" | "red" | "muted";

/**
 * The seller's own pill on their listing's page — the app's ListingStatusPill (listing_card.dart), which the app's
 * headline draws to the seller in the deal chip's place (listing_page.dart `_headline`: `if (_isMine)
 * ListingStatusPill(listing: listing)`, and «محجوز» / «تم البيع» only `!_isMine`). Read from why the board does not show
 * the listing, whose order is the pill's (`whyHidden`, as `sellerStatusOf`): the review, the sale, a run that has ended,
 * the seller's pause. A listing the board shows — `null`, or held off it for none of those (`held`, `notMoved`) — is
 * «منشور», as the app's pill says of an approved listing, reserved or not.
 */
export function ownerPillOf(hidden: HiddenStatus | null): { label: string; tone: OwnerPillTone } {
  switch (hidden) {
    case "rejected": return { label: LISTING_STATUS_LABEL.rejected, tone: "red" };
    case "pending": return { label: LISTING_STATUS_LABEL.pending, tone: "amber" };
    case "sold": return { label: DEAL_STATUS_LABEL.sold, tone: "muted" };
    case "ended": return { label: RUN_ENDED_LABEL, tone: "red" };
    case "paused": return { label: PAUSED_LABEL, tone: "muted" };
    default: return { label: LISTING_STATUS_LABEL.approved, tone: "accent" };
  }
}

/**
 * The banner's sentence over a hidden listing. «متوقف مؤقتاً» is the app's word for the seller's pause, where the page
 * said «موقوف» for a pause, a sale and an ended run alike; an ended run says the notice under the seller's card
 * (RUN_ENDED_NOTICE), since that is what to do about it.
 */
export const HIDDEN_NOTICE: Record<HiddenStatus, string> = {
  notMoved: "هذا الإعلان منشور ولم يُنقل إلى اللوحة الجديدة بعد، فلا يظهر للزوار حتى يُنقل",
  rejected: "هذا الإعلان مرفوض ولا يظهر للزوار",
  pending: "هذا الإعلان قيد المراجعة ولا يظهر للزوار بعد",
  sold: "تم بيع هذا الإعلان فلا يظهر للزوار",
  paused: "هذا الإعلان متوقف مؤقتاً ولا يظهر للزوار",
  ended: RUN_ENDED_NOTICE,
  held: "هذا الإعلان لا يظهر للزوار الآن",
};

const given = (s: string | null | undefined): string | null => (s === null || s === undefined || s === "" ? null : s);

/** A Firestore listing, as its page. */
export function detailFromListing(l: Listing): ListingDetailView {
  const { href: _href, postedAt: _posted, coverImage: _cover, ...card } = cardFromListing(l);
  return {
    ...card,
    canonicalPath: `/marketplace/${encodeURIComponent(l.id)}`,
    description: l.description,
    images: l.images,
    model: given(l.model),
    minOrder: l.minOrder > 0 ? l.minOrder : null,
    priceNegotiable: l.priceNegotiable,
    vatIncluded: l.vatIncluded,
    district: given(l.district),
    specs: l.specs,
    postedAt: parseStamp(l.date),
    views: l.views,
    hidden: isLive(l) ? null : { status: whyHidden(l), reviewNote: l.reviewNote },
    report: { reportedPhone: l.ownerPhone, contentId: l.id },
    advertiserName: given(l.ownerName),
    advertiserRatings: null,
    advertiserImageUrl: "",
    advertKey: null,
  };
}

/** A Postgres listing (core's H3), as its page: with its place names. */
export function listingDetailFromCore(
  d: CoreDetail,
  place: { city: string | null; district: string | null },
): ListingDetailView {
  const { href: _href, postedAt: _posted, coverImage: _cover, ...card } = listingCardFromCore(
    { ...d, coverImage: d.images[0] ?? null }, { city: place.city });
  const posted = d.postedAt ? new Date(d.postedAt) : null;
  return {
    ...card,
    canonicalPath: `/marketplace/${encodeURIComponent(d.slug ?? d.id)}`,
    description: d.description,
    images: d.images,
    model: given(d.model),
    minOrder: d.minOrder !== null && d.minOrder > 0 ? d.minOrder : null,
    priceNegotiable: d.priceNegotiable,
    vatIncluded: d.vatIncluded,
    district: place.district,
    // «بدون توصيل» is a fact the Firestore page printed only when the listing ALSO said
    // delivery was available — a contradiction the loader now resolves (6a). A consistent
    // Firestore listing that does not deliver printed no delivery line; so neither does this.
    deliveryScope: card.deliveryScope === "none" ? null : card.deliveryScope,
    specs: d.specs,
    postedAt: posted && !Number.isNaN(posted.getTime()) ? posted : null,
    views: d.views,
    hidden: null,
    report: null,
    advertiserName: given(d.sellerName?.trim()),
    advertiserRatings: d.sellerRatings ? summaryOf(d.sellerRatings) : null,
    advertiserImageUrl: d.sellerImageUrl?.trim() ?? "",
    advertKey: d.id,
  };
}
