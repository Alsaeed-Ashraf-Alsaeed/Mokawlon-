// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A property card, as every public surface shows one — the board, the city
 * pages, the home strip, the similar-listings rail, a saved shortlist.
 *
 * ## Why a shape of its own
 *
 * The card used to take the whole `Property`: forty fields, of which it reads
 * sixteen. That worked while one database fed it. The Postgres board does not
 * have forty fields to give — core's card query (`backend/core/src/properties.ts`,
 * `CARD_COLUMNS`) selects what a card may publish and withholds the rest — so
 * handing that row to a component typed for `Property` would mean inventing the
 * missing twenty-four. Some inventions are not neutral: an empty
 * `adLicenseExpiry` is what the model reads as a LAPSED licence.
 *
 * So both databases map INTO this shape, and nothing else reaches a card. It is
 * also the card's public surface written down: what is not a field here cannot be
 * rendered by the card, and the list is pinned, literally, in
 * `property-card.test.ts`.
 *
 * ## What it deliberately does not carry
 *
 * Every way to reach the advertiser (`ownerPhone`, `contactPhone`, `ownerName`),
 * where the property is more precisely than its district (`lat`, `lng`,
 * `nationalAddress`, `locationUrl`), the free-form `specs` beyond the four counts,
 * the other licence numbers, and all moderation state. A card links to the detail
 * page, which is where contact happens. The author's own «عقاراتي» needs the
 * moderation label, and gets it beside the card (`ownerStatusOf`), not in it.
 *
 * ## Absence is `null`
 *
 * Firestore stores "not given" as `0` or `""`; core returns `null`. The card says
 * `null` for both, so a price of zero is never a price. The deal is the one field read
 * the app's way instead (`dealStatusFromCore`): absent is «متاح», as the app reads it.
 */
import { roomCountsOf, type OfferGroup, type Property, type PropertyDealStatus } from "./property";
import { hasAreaQuestion } from "./propertyAsked";
import { asString } from "./parse";
import type { PropertyCard as CoreCard } from "../../../../backend/core/src/properties.ts";

export interface PropertyCardView {
  /** The detail page's path, `/properties/<segment>`. Also the card's React key. */
  href: string;
  title: string;
  coverImage: string | null;
  /** A catalogue key; unknown or absent keys label as the generic «عقار». */
  propertyType: string | null;
  offerType: string | null;
  /** `null` when the row does not say — never defaulted, because a card rendering
   *  «للبيع» or «متاح» for a value it was not given is a claim nobody made. */
  offerGroup: OfferGroup | null;
  /** Never null from either database: the app reads an absent, blank or unknown word as «متاح» (`dealStatusFromCore`). */
  dealStatus: PropertyDealStatus | null;
  city: string | null;
  district: string | null;
  /** `null` is «على السوم» — no price stated. */
  price: number | null;
  rooms: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  floors: number | null;
  area: number | null;
  /** Shown on the card because REGA requires the advertising licence number displayed WITH the ad. */
  adLicenseNumber: string | null;
}

/**
 * What the card's licence line says before the REGA advertising licence's number: the app's `kVerifiedAd`
 * (`mobile-app/lib/ui/widgets/properties/property_card.dart`). The line is «إعلان موثّق · ترخيص <number>», the
 * app's `verifiedAdLine` (owner, 18 Nov 2026: «licence number should be seen in the properties … as REGA said»);
 * no other licence number reaches a card.
 */
export const VERIFIED_AD = "إعلان موثّق";

/** The licence line as text, as the app's `verifiedAdLine(number)` writes it. */
export const verifiedAdLine = (number: string): string => `${VERIFIED_AD} · ترخيص ${number}`;

/** "" is how the Firestore model says a text field was not given. */
const given = (s: string): string | null => (s === "" ? null : s);

/** A Firestore listing, as a card. */
export function cardFromProperty(p: Property): PropertyCardView {
  const counts = roomCountsOf(p);
  return {
    href: `/properties/${encodeURIComponent(p.id)}`,
    title: p.title,
    coverImage: p.images[0] ? p.images[0] : null,
    propertyType: given(p.propertyType),
    offerType: given(p.offerType),
    offerGroup: p.offerGroup,
    dealStatus: p.dealStatus,
    city: given(p.city),
    district: given(p.district),
    price: p.price > 0 ? p.price : null,
    rooms: counts.rooms,
    bedrooms: counts.bedrooms,
    bathrooms: counts.bathrooms,
    floors: counts.floors,
    area: counts.area,
    adLicenseNumber: given(p.adLicenseNumber),
  };
}

const OFFER_GROUPS: readonly OfferGroup[] = ["sale", "rent", "wanted", "other"];
const oneOf = <T extends string>(allowed: readonly T[], v: string | null): T | null =>
  v !== null && (allowed as readonly string[]).includes(v) ? (v as T) : null;

/**
 * Where the deal stands, as the app's `_dealStatusFrom` reads every advert (property_model.dart): the word trimmed, a word
 * it knows is itself, and absent, blank or ANY other word «متاح» — the app's API build fills an absent one with
 * 'available' before it gets there (properties_api.dart, properties_owner.dart). For core's card here, core's page
 * (detailFromCore) and the page's island (propertyLive.ts). Not the goods' rule (listing.ts `dealStatusFrom`), under
 * which an unknown word is «محجوز»: the app reads the two apart.
 */
export function dealStatusFromCore(v: unknown): PropertyDealStatus {
  const s = asString(v).trim();
  return s === "available" || s === "reserved" || s === "closed" ? s : "available";
}

/**
 * A Postgres listing, as a card: core's G1 card (`backend/core/src/properties.ts`)
 * plus the place names `cardPlaceNames` resolved for it.
 *
 * Reads only what the card shows. Core's card also carries `description`,
 * `advertiserRole`, `priceNegotiable`, `postedAt`, the ids and `districtRaw`; none
 * of them is copied into the card, and `description` above all — free text carries
 * whatever was typed into it (`mokawlon-e6`). The board's CURSOR, beside the cards,
 * does carry the last card's `postedAt` and id; see `propertyCardsPostgres.ts`.
 *
 * The link is the slug, which the Postgres detail page resolves; the id when a row
 * has none.
 */
export function cardFromCore(
  c: CoreCard,
  place: { city: string | null; district: string | null },
): PropertyCardView {
  return {
    href: `/properties/${encodeURIComponent(c.slug ?? c.id)}`,
    title: c.title,
    coverImage: c.coverImage === null || c.coverImage === "" ? null : c.coverImage,
    propertyType: c.propertyType === "" ? null : c.propertyType,
    offerType: c.offerType === "" ? null : c.offerType,
    offerGroup: oneOf(OFFER_GROUPS, c.offerGroup),
    dealStatus: dealStatusFromCore(c.dealStatus),
    city: place.city,
    district: place.district,
    price: c.price !== null && c.price > 0 ? c.price : null,
    rooms: c.rooms,
    bedrooms: c.bedrooms,
    bathrooms: c.bathrooms,
    floors: c.floors,
    // No area for a type the form asks none of (a bed, a parking bay, an advertising board), though an older advert may
    // hold one: property_card.dart's `property.area > 0 && property.hasAreaQuestion`, as roomCountsOf reads a Firestore
    // advert. A row with no type is the app's '' (propertyJsonFromApi), a type it does not know: it draws what it holds.
    area: c.area !== null && c.area > 0 && hasAreaQuestion(c.propertyType ?? "") ? c.area : null,
    adLicenseNumber: c.adLicenseNumber === null || c.adLicenseNumber === "" ? null : c.adLicenseNumber,
  };
}

