// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A marketplace card, as every surface shows one — the board, a saved shortlist, the
 * seller's own «عروضي».
 *
 * ## Why a shape of its own
 *
 * The card took the whole `Listing`: forty-odd fields, of which it reads fifteen. The
 * Postgres board has no forty to give — core's card query (`backend/core/src/listings.ts`,
 * `CARD_COLUMNS`) selects what a card may publish — so, as for properties
 * (`propertyCard.ts`), both databases map INTO this shape and nothing else reaches a card.
 * The key list is pinned, literally, in `listing-card.test.ts`.
 *
 * ## What it deliberately does not carry
 *
 * Every way to reach the seller (`ownerPhone`, `contactPhone`, `ownerName`), where the goods
 * are more precisely than the city (`district`, `lat`, `lng`, `locationUrl`), the
 * description and the specs, `model`, `minOrder`, VAT and negotiability, and all
 * moderation state. A card links to the detail page, which is where contact happens.
 *
 * ## Absence is `null`
 *
 * Firestore says "not given" with `0` or `""`, Postgres with NULL or `unstated`; the card
 * says `null` for all of them, so a price of zero is never a price.
 */
import { offerInfo, typeSpec } from "@/lib/generated/listingSchema";
import {
  CONDITION_LABEL,
  dealStatusFrom,
  deliveryLabel,
  type DeliveryScope,
  type Listing,
  type ListingCondition,
  type ListingDealStatus,
  type PriceUnit,
} from "./listing";
import type { ListingCard as CoreCard } from "../../../../backend/core/src/listings.ts";

type Stated<T extends string> = Exclude<T, "">;

export interface ListingCardView {
  /** The detail page's path, `/marketplace/<segment>`. Also the card's React key. */
  href: string;
  title: string;
  coverImage: string | null;
  /** A catalogue leaf key; an unknown key labels as itself. */
  category: string | null;
  offerType: string | null;
  dealStatus: ListingDealStatus | null;
  /** `null` when not stated — Firestore's 0, Postgres's 0 read through `statedNum`. */
  quantity: number | null;
  unit: string | null;
  condition: Stated<ListingCondition> | null;
  brand: string | null;
  /** Only a scope that says the seller delivers or does not; unstated is `null`. */
  deliveryScope: Stated<DeliveryScope> | null;
  /** `null` is «السعر عند الطلب». */
  price: number | null;
  priceUnit: Stated<PriceUnit> | null;
  /** The seller's own words for the price, shown instead of the number when given. */
  priceText: string | null;
  city: string | null;
  /** When it was posted, as either database writes it; the card shows it relative. */
  postedAt: string | null;
}

const given = (s: string | null | undefined): string | null => (s === null || s === undefined || s === "" ? null : s);

/** A Firestore listing, as a card. */
export function cardFromListing(l: Listing): ListingCardView {
  return {
    href: `/marketplace/${encodeURIComponent(l.id)}`,
    title: l.title,
    coverImage: l.images[0] ? l.images[0] : null,
    category: given(l.category),
    offerType: given(l.offerType),
    dealStatus: l.dealStatus,
    quantity: l.quantity > 0 ? l.quantity : null,
    unit: given(l.unit),
    condition: l.condition === "" ? null : l.condition,
    brand: given(l.brand),
    // The card showed the scope only when the listing said it delivers: the stored boolean
    // and the scope are two halves of one fact (`deliveryAvailableFor`), and the boolean won.
    deliveryScope: l.deliveryAvailable && l.deliveryScope !== "" ? l.deliveryScope : null,
    price: l.price > 0 ? l.price : null,
    priceUnit: l.priceUnit === "" ? null : l.priceUnit,
    priceText: given(l.priceText),
    city: given(l.city),
    postedAt: given(l.date),
  };
}

const CONDITIONS: Record<string, Stated<ListingCondition>> = {
  // The one label that is not the wire name: Dart cannot name an enum member `new`.
  isNew: "new", likeNew: "likeNew", used: "used", refurbished: "refurbished", scrap: "scrap",
};
const PRICE_UNITS: readonly Stated<PriceUnit>[] = ["total", "perUnit", "perHour", "perDay", "perWeek", "perMonth"];
const SCOPES: readonly Stated<DeliveryScope>[] = ["none", "city", "region", "kingdom"];
const oneOf = <T extends string>(allowed: readonly T[], v: string | null): T | null =>
  v !== null && (allowed as readonly string[]).includes(v) ? (v as T) : null;

/** A Postgres condition, as the site names it (null for one it does not know): the card's, and the moderators' queue's. */
export const conditionFromCore = (v: string | null): Stated<ListingCondition> | null =>
  v !== null && Object.hasOwn(CONDITIONS, v) ? CONDITIONS[v] : null;

/** A Postgres price unit, as the site names it (null for one it does not know). */
export const priceUnitFromCore = (v: string | null): Stated<PriceUnit> | null => oneOf(PRICE_UNITS, v);

/**
 * A Postgres deal status, as the app's `_dealStatusFrom` reads every listing (`dealStatusFrom`): a word it knows is
 * itself, absent or blank «متاح», any other word «محجوز» — never null, so an unknown word still draws the card's chip.
 */
export const dealStatusFromCore = (v: string | null): ListingDealStatus => dealStatusFrom(v);

/**
 * A Postgres listing, as a card: core's H1 card plus the city name `cardPlaceNames`
 * resolved for it.
 *
 * Reads only what the card shows. Core's card also carries `description`, `model`,
 * `minOrder`, `priceNegotiable`, `vatIncluded`, the place ids and `districtRaw`; none is
 * copied — `description` above all, which is free text. The link is the slug, which the
 * Postgres detail page resolves; the id when a row has none.
 */
export function listingCardFromCore(c: CoreCard, place: { city: string | null }): ListingCardView {
  return {
    href: `/marketplace/${encodeURIComponent(c.slug ?? c.id)}`,
    title: c.title,
    coverImage: given(c.coverImage),
    category: given(c.categoryKey),
    offerType: given(c.offerType),
    dealStatus: dealStatusFromCore(c.dealStatus),
    quantity: c.quantity !== null && c.quantity > 0 ? c.quantity : null,
    unit: given(c.unitKey) ?? given(c.unitRaw),
    condition: conditionFromCore(c.condition),
    brand: given(c.brand),
    deliveryScope: oneOf(SCOPES, c.deliveryScope),
    price: c.price !== null && c.price > 0 ? c.price : null,
    priceUnit: priceUnitFromCore(c.priceUnit),
    priceText: given(c.priceText),
    city: place.city,
    postedAt: given(c.postedAt),
  };
}

/** The catalogue label of the card's category, or the key itself when the catalogue has none. */
export const cardTypeLabel = (c: Pick<ListingCardView, "category">): string =>
  c.category === null ? "" : (typeSpec(c.category)?.label ?? c.category);

export const cardOfferLabel = (c: Pick<ListingCardView, "offerType">): string =>
  c.offerType === null ? "" : (offerInfo(c.offerType)?.label ?? "");

/**
 * The price, as a person reads it — the seller's words, then the number with its unit, then
 * «السعر عند الطلب». The same three cases `priceLabel` reads off a `Listing`.
 */
export function cardPriceLabel(c: Pick<ListingCardView, "priceText" | "price" | "priceUnit" | "unit">): string {
  if (c.priceText !== null && c.priceText.trim()) return c.priceText.trim();
  if (c.price === null) return "السعر عند الطلب";
  const n = Math.trunc(c.price).toLocaleString("en-US");
  switch (c.priceUnit) {
    case "perUnit":
      return c.unit ? `${n} ريال / ${c.unit}` : `${n} ريال`;
    case "perHour":
      return `${n} ريال / ساعة`;
    case "perDay":
      return `${n} ريال / يوم`;
    case "perWeek":
      return `${n} ريال / أسبوع`;
    case "perMonth":
      return `${n} ريال / شهر`;
    default:
      return `${n} ريال`;
  }
}

/** The one scan line: «٥٠ طن · جديد · توصيل داخل المنطقة» — as `metaLine` reads it off a `Listing`. */
export function cardMetaLine(c: Pick<ListingCardView, "quantity" | "unit" | "condition" | "brand" | "deliveryScope">): string {
  const parts: string[] = [];
  if (c.quantity !== null) parts.push(c.unit ? `${c.quantity} ${c.unit}` : `${c.quantity}`);
  if (c.condition !== null) parts.push(CONDITION_LABEL[c.condition]);
  else if (c.brand !== null) parts.push(c.brand);
  if (c.deliveryScope !== null && c.deliveryScope !== "none") parts.push(deliveryLabel(c.deliveryScope));
  return parts.join(" · ");
}
