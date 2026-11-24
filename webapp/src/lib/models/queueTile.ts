// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A MODERATOR'S HISTORY ROW AS THE APP DRAWS IT (round 18, batch T): the tile, the person line, and the advert a tap on the tile opens.
//
// The app draws each row of a queue's «الكل» «المنشورة» «المكتملة» «المرفوضة» tabs as the queue's own LIST TILE (`PropertyListTile`,
// `ListingListTile`, `SponsoredAdListTile`, and `ProjectCard` over a footer), with the footer — the publisher's name line, the
// badge, the reason, «عرض» and the takedown — as the tile's trailing (queue_history.dart's `_footer`), and the whole tile opens the
// advert's page from the queue's OWN row (`PropertyPage(property: p)`): so a done deal, a paused, an expired, a licence-lapsed and
// an owner-hidden advert open for the moderator, whose row is all the page has. The site draws its own cards (the same the boards
// draw) from the same row, and the advert as a sheet of what the row carries, read-only.
//
// What a tile is made of is the board's own mapping, never a second one: the property's and the good's go through the very mappers
// the boards' cards go through (`cardFromCore`, `listingCardFromCore`), so a queue row and a board card of the same advert are one
// card; the sponsored advert's and the project's say the same fields the board's mappers read. The row carries no count of views or
// offers (the app's queue reader reads none either), so a project's tile says none.
import type { QueuedProperty } from "../../../../backend/core/src/property-write.ts";
import type { QueuedListing } from "../../../../backend/core/src/listing-write.ts";
import type { QueuedAd } from "../../../../backend/core/src/ad-write.ts";
import type { QueuedRequest } from "../../../../backend/core/src/request-admin.ts";
import type { PropertyCard as CorePropertyCard } from "../../../../backend/core/src/properties.ts";
import type { ListingCard as CoreListingCard } from "../../../../backend/core/src/listings.ts";
import { NO_PUBLISHER, adPriceOf, kindLabelOf, stampOf, type AdCardView } from "./adCard";
import type { AskedServiceStatus } from "./askedService";
import { listingCardFromCore, type ListingCardView } from "./listingCard";
import { propertyRow, type PropertyRowApi } from "./propertyQueueApi";
import { listingRow, type ListingRowApi } from "./listingQueueApi";
import { adRow, type AdRowApi } from "./adQueueApi";
import { projectRow, type ProjectRowApi } from "./projectQueueApi";
import { cardFromCore as propertyCardFromCore, type PropertyCardView } from "./propertyCard";
import { profileHref } from "./publicProfile";
import { projectCardPlace, projectCardPrice, projectCardTitle, type RequestCardView } from "./requestCard";
import type { QueueKind } from "./queueHistory";

/** What a history row's tile is: the queue's own card, as its board draws one. */
export type HistoryTile =
  | { kind: "property"; card: PropertyCardView }
  | { kind: "listing"; card: ListingCardView }
  | { kind: "ad"; card: AdCardView }
  | { kind: "request"; card: RequestCardView };

/**
 * The publisher's name line (queue_person_line.dart): their picture, and a tap that opens their profile through the moderators' own door
 * (`by-account`, 0432) by the account id the row carries. A row that names nobody has no `link`: the line stands alone, with no picture
 * and no tap.
 */
export interface HistoryPerson {
  /** The line's words, whole: «المعلن: …». */
  line: string;
  link: { href: string; imageUrl: string } | null;
}

/** The raw row of core's history, whichever queue it is. */
export type QueuedRow = QueuedProperty | QueuedListing | QueuedAd | QueuedRequest;

/** What the catalogues name for a row: its city and district, and the trades it is filed under. */
export interface RowNames { city: string | null; district: string | null; trades: string[] }

const blank = (s: string | null | undefined): boolean => (s ?? "").trim() === "";

// ---------------------------------------------------------------- the tile

/** A queue's property as the board's own card: the same mapper, so the same rules (a licence that has lapsed is not a «إعلان موثّق»). */
function propertyBoardCard(r: QueuedProperty): CorePropertyCard {
  return {
    id: r.id, slug: r.slug, title: r.title, description: "", propertyType: r.propertyType, offerType: r.offerType, offerGroup: r.offerGroup,
    advertiserRole: r.advertiserRole, cityId: r.cityId, regionId: null, districtId: r.districtId, districtRaw: null, area: r.area,
    price: r.price, priceNegotiable: false, dealStatus: r.dealStatus,
    // The app's card: `property.isLicenceExpired ? '' : property.adLicenseNumber.trim()` (property_card.dart, `_body`).
    adLicenseNumber: r.licenceLapsed ? null : r.adLicenseNumber.trim(), adLicenseExpiry: r.adLicenseExpiry,
    coverImage: r.photos[0] ?? null, postedAt: r.postedAt, rooms: r.rooms, bedrooms: r.bedrooms, bathrooms: r.bathrooms, floors: r.floors,
  };
}

function listingBoardCard(r: QueuedListing): CoreListingCard {
  return {
    id: r.id, slug: r.slug, title: r.title, description: "", categoryKey: r.categoryKey, offerType: r.offerType, offerGroup: null,
    condition: r.condition, brand: null, model: null, quantity: r.quantity, minOrder: null, unitKey: r.unitKey, unitRaw: r.unitRaw,
    price: r.price, priceText: r.priceText, priceUnit: r.priceUnit, priceNegotiable: false, vatIncluded: false, cityId: r.cityId,
    regionId: null, districtId: null, districtRaw: null, deliveryScope: null, deliveryAvailable: false, dealStatus: r.dealStatus,
    coverImage: r.photos[0] ?? null, postedAt: r.postedAt,
  };
}

/** The sponsored advert's card (`SponsoredAdCard`): who is speaking is the publisher, as the app's card says it (`أحد المستخدمين` for none). */
function adTile(a: QueuedAd, names: RowNames): AdCardView {
  return {
    href: "",
    title: a.title,
    coverImage: a.photos[0]?.url ?? null,
    publisher: blank(a.publisherName) ? NO_PUBLISHER : a.publisherName,
    kindLabel: kindLabelOf(a.kind),
    postedAt: stampOf(a.postedAt),
    price: adPriceOf(a.price, a.priceText),
    place: names.city,
    trades: names.trades.slice(0, 2),
  };
}

/** The project's card (`ProjectCard`): the board's own reading of the same fields; the queue's row carries no offers and no views. */
function requestTile(r: QueuedRequest, names: RowNames): RequestCardView {
  const photos = r.sitePhotos;
  return {
    href: "",
    title: projectCardTitle(r.projectTypeKey, names.trades),
    placeLine: projectCardPlace(r.contractScope, names.city ?? "مدينة غير محددة", names.district),
    details: r.details,
    price: projectCardPrice(r.budgetMin, r.budgetMax),
    cover: photos[0] ? photos[0] : null,
    trades: names.trades,
    postedAt: stampOf(r.postedAt),
    status: r.status as AskedServiceStatus,
    isUrgent: r.isUrgent,
    applicationsCount: 0,
    views: 0,
    photoCount: photos.length,
    start: null,
    saveId: null,
  };
}

/**
 * A row's tile. Its `href` is empty: the page's own address for the advert's view is the caller's (it knows the tab, the cursor and the
 * question), and it writes it in.
 */
export function tileOf(kind: QueueKind, r: QueuedRow, names: RowNames): HistoryTile {
  switch (kind) {
    case "property": return { kind, card: { ...propertyCardFromCore(propertyBoardCard(r as QueuedProperty), names), href: "" } };
    case "listing": return { kind, card: { ...listingCardFromCore(listingBoardCard(r as QueuedListing), names), href: "" } };
    case "ad": return { kind, card: adTile(r as QueuedAd, names) };
    case "request": return { kind, card: requestTile(r as QueuedRequest, names) };
  }
}

// ----------------------------------------------------------------- the person

/** The row's publisher: who they are on the line, and the account id and picture the row was read with. */
function publisherOf(kind: QueueKind, r: QueuedRow, names: RowNames): { id: string; image: string | null; line: string } {
  switch (kind) {
    case "property": {
      const p = r as QueuedProperty;
      return { id: p.ownerId, image: p.ownerImageUrl, line: `المعلن: ${propertyRow(p, names).advertiser}` };
    }
    case "listing": {
      const l = r as QueuedListing;
      return { id: l.sellerId, image: l.sellerImageUrl, line: `المعلن: ${l.sellerName}` };
    }
    case "ad": {
      // The publisher's name, else the number the advert itself publishes (`ad.callablePhone`).
      const a = r as QueuedAd;
      return { id: a.publisherId, image: a.publisherImageUrl, line: blank(a.publisherName) ? (a.contactPhone ?? "").trim() : a.publisherName };
    }
    case "request": {
      const q = r as QueuedRequest;
      return { id: q.customerId, image: q.customerImageUrl, line: blank(q.customerName) ? "بدون اسم" : q.customerName };
    }
  }
}

/** The name line of a row (`QueuePersonLine`): a row whose account id is blank names nobody, and its line has no picture and no tap. */
export function personOf(kind: QueueKind, r: QueuedRow, names: RowNames): HistoryPerson {
  const who = publisherOf(kind, r, names);
  return { line: who.line, link: blank(who.id) ? null : { href: profileHref("account", who.id), imageUrl: (who.image ?? "").trim() } };
}

// ------------------------------------------------------------------ the sheet

/** The advert a tap on the tile opens, as the queue's own row has it: what the row carries, labelled as the pending queue labels it. */
export type SheetBody =
  /** `nafath`: the publisher's account is verified through النفاذ: drawn as the badge every viewer reads (the owner, 21 Nov 2026), beside the advertiser. */
  | { kind: "property"; row: PropertyRowApi; nafath: boolean }
  | { kind: "listing"; row: ListingRowApi; photos: string[] }
  | { kind: "ad"; row: AdRowApi }
  /** `title`: the project card's own heading (`projectCardTitle`): the project type's name, else its trades, else «طلب مشروع». */
  | { kind: "request"; row: ProjectRowApi; title: string };

export interface AdvertSheet {
  id: string;
  /** The footer's badge, as the list says it. */
  badge: string;
  /** The reason a refused advert was given; empty otherwise. */
  reason: string;
  /** Whether G3's hide applies: the advert is live. */
  hide: boolean;
  person: HistoryPerson;
  body: SheetBody;
}

/** The sheet of a row: the pending queue's own row models (`propertyRow`, `listingRow`, `adRow`, `projectRow`) over the same row. */
export function bodyOf(kind: QueueKind, r: QueuedRow, names: RowNames): SheetBody {
  switch (kind) {
    case "property": return { kind, row: propertyRow(r as QueuedProperty, names), nafath: (r as QueuedProperty).checks.nafathVerified };
    case "listing": return { kind, row: listingRow(r as QueuedListing, names.city), photos: (r as QueuedListing).photos };
    case "ad": return { kind, row: adRow(r as QueuedAd, names.city) };
    // No line about an earlier refusal: the app draws it on the WAITING row alone, and neither its history footer nor the page a tile opens has it.
    case "request": {
      const q = r as QueuedRequest;
      return { kind, row: { ...projectRow(q, { place: names.city, services: names.trades }), previousLine: null }, title: projectCardTitle(q.projectTypeKey, names.trades) };
    }
  }
}
