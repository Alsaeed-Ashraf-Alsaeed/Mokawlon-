// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
 * `null` for both, so a price of zero is never a price.
 */
import { roomCountsOf, type OfferGroup, type Property, type PropertyDealStatus } from "./property";

export interface PropertyCardView {
  /** The detail page's path, `/properties/<segment>`. Also the card's React key. */
  href: string;
  title: string;
  coverImage: string | null;
  /** A catalogue key; unknown or absent keys label as the generic «عقار». */
  propertyType: string | null;
  offerType: string | null;
  offerGroup: OfferGroup;
  dealStatus: PropertyDealStatus;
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
