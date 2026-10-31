// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
 *    Postgres page is always a live listing and says `null`. `notMoved` is a listing live on
 *    Firestore that Postgres holds no row for yet — approved there after the last load
 *    (`listingPage.ts`).
 *  - `report`: the report menu writes Firestore by document id AND by the seller's LOGIN
 *    number, which a client component then carries into the HTML. The Postgres page has
 *    no such number and must not gain one (as on the property page, `mokawlon-47`), so it
 *    shows no report menu: `null`.
 *  - `advertKey` is the other way round: the listing's id on the new backend, what «مراسلة» opens a conversation by
 *    (J2 by advert, W-14c: the server finds the seller from it), `null` on Firestore. A listing's id, never a person's.
 *  - `advertiserName`: Firestore stored the seller's name on the listing. Postgres has it
 *    only on the account, which `accounts_read` does not open to the public for a seller
 *    who is not a contractor; the property page needed a definer for REGA's rule that an
 *    advert name its advertiser, and goods carry no such rule. So `null` on Postgres, and
 *    the «المعلن» line is not shown.
 *
 * ## Absence is `null`, as on the card
 */
import { parseStamp } from "@/lib/models/askedService";
import { isLive, type Listing } from "@/lib/models/listing";
import { cardFromListing, listingCardFromCore, type ListingCardView } from "./listingCard";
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
  /** The number the seller chose to publish, digits only; `""` is no call button. Never the login number. */
  contactDigits: string;
  /** Every spec answer, filtered by the catalogue on Postgres; the page walks the catalogue to show them. */
  specs: Record<string, unknown>;
  postedAt: Date | null;
  /** Firestore only: why a hidden listing is shown to its seller or a moderator. */
  hidden: { status: "pending" | "rejected" | "paused" | "notMoved"; reviewNote: string } | null;
  /** Firestore only: what the report menu needs. */
  report: { reportedPhone: string; contentId: string } | null;
  advertiserName: string | null;
  /** Postgres only: the listing's id, what «مراسلة» opens a conversation by (J2 by advert). */
  advertKey: string | null;
}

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
    // NO FALLBACK TO THE OWNER'S LOGIN NUMBER — see the page and `listing-detail.ts`.
    contactDigits: l.contactPhone.replace(/\D/g, ""),
    specs: l.specs,
    postedAt: parseStamp(l.date),
    hidden: isLive(l)
      ? null
      : { status: l.status === "rejected" ? "rejected" : l.status === "pending" ? "pending" : "paused", reviewNote: l.reviewNote },
    report: { reportedPhone: l.ownerPhone, contentId: l.id },
    advertiserName: given(l.ownerName),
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
    contactDigits: d.contactPhone.replace(/\D/g, ""),
    specs: d.specs,
    postedAt: posted && !Number.isNaN(posted.getTime()) ? posted : null,
    hidden: null,
    report: null,
    advertiserName: null,
    advertKey: d.id,
  };
}
