// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A property's own page, as both databases give it (5e).
 *
 * The page used to take the whole Firestore `Property` — forty fields, among them
 * `ownerPhone`, the review state and the status. Core's G5
 * (`backend/core/src/property-detail.ts`) has a different forty: ids instead of
 * names, no coordinate, no owner. So both map INTO this shape and the page reads
 * nothing else. What is not a field here cannot be rendered, or serialised into the
 * HTML through a client component's props; the list is pinned, literally, in
 * `propertyDetail.test.ts`.
 *
 * ## Absence
 *
 * `null` for "not given", never a stand-in: no «للبيع» for a missing offer group, no
 * 0 views for an unknown count (a Postgres page shows the database's own count, content_view_counts, as the listing's
 * page does: rev11's FEATURE REVIEW 27, F-2), no map for a listing with no coordinate.
 *
 * ## Two fields are Firestore's, for the window before the write flip
 *
 *  - `writeId`: reporting still writes Firestore, keyed by the document id, and so do
 *    saving and counting a view in a Firebase build (in a build for the new backend both
 *    are the API's, by `saveKey`: W-2v, W-2x). On Postgres it is
 *    `property_firestore_id` (0215); null hides the widgets rather than writing a key
 *    Firestore does not know.
 *  - `reportedPhone`: the report menu's owner check and its payload. The Firestore
 *    page has always shipped the owner's LOGIN number here, into a client component's
 *    props and so into the HTML (`mokawlon-e6`, AR). The Postgres page has no such
 *    number to ship, and sends `""`.
 *
 * `lat`/`lng` are on both pages since 23 Nov 2026 (the owner: «a saved location is shown to viewers … the whole map thing
 * has to work perfectly»; pathwalk F28: a viewer's page drew no map because the detail carried no pin). Core's G5 serves
 * them as the pin the map already publishes for every live advert, both numbers or neither, and the page draws them as
 * `SavedLocationMap` (a picture of the pin that opens a read-only map). The raw coordinate column never travels.
 *
 * ## One field is Postgres's
 *
 *  - `saveKey`: the listing's id, what the save toggle saves and the view counter counts
 *    while visitors sign in on the new backend (W-2v: L2 and L3; W-2x: G11; each by the
 *    API's own id). The board's API answers it to
 *    anybody (G3), and the page's own address falls back to it when there is no slug.
 *    `null` on Firestore.
 *
 * ## What a Postgres page does not offer, until the write flip (`mokawlon-47`)
 *
 *  - REPORTING AND BLOCKING. The report menu writes Firestore and needs the owner's
 *    login number — the rules refuse a report without one, a block is keyed by it, and
 *    the menu hides itself from the owner by comparing it. The Postgres page has no
 *    such number and must not gain one (AR), so the menu is not shown there
 *    (`pageWidgets`) until a report path that needs no phone exists.
 *  - The advertiser's name AS POSTED. Firestore stored the name at posting; Postgres
 *    reads the account's current name, so a renamed account shows its new name.
 *
 * ## The owner's own ad, off the board (PILL-SIBLINGS c)
 *
 *  - `hidden`: why an ad the board does not show is being shown — on the new backend's
 *    sign-in, to its owner alone, read as its owner (`ownPropertyDetail`, `propertyPage.ts`);
 *    the app's property page draws its pill for its owner the same way. `null` on every public
 *    page, of either database: a Firestore page is a live ad or none.
 *
 * ## No contact number
 *
 * The advert's typed number reaches no page of either database: «مراسلة» is the one door (the owner, 10 Nov 2026:
 * contact through the app only; property_page.dart's `_contactBar`), so the view has no field to carry it.
 */
import { parseStamp } from "@/lib/models/askedService";
import {
  isLicenceExpired, isRunEnded,
  type AdvertiserRole, type OfferGroup, type Property, type PropertyDealStatus,
} from "@/lib/models/property";
import { typeSpec } from "@/lib/generated/propertySchema";
import {
  extraLicenceBadge, LICENCE_SPEC_BADGES, licenceNumberGiven, PUBLISHER_VERIFIED, VERIFIED_AD,
} from "@/lib/models/licenceBadges";
import { askedFields, hasAreaQuestion } from "@/lib/models/propertyAsked";
import { dealStatusFromCore } from "@/lib/models/propertyCard";
import { summaryOf, type RatingSummary } from "@/lib/models/ratings";
import type { PropertyDetail as CoreDetail } from "../../../../backend/core/src/property-detail.ts";
import type { PublicProfile } from "../../../../backend/core/src/profiles.ts";

export interface PropertyDetailView {
  /** The page's own path, which is also its canonical URL. */
  canonicalPath: string;
  /** The key Firestore writes use until the write flip; null hides the report menu, and in a Firebase build the save
   *  and the view counter too. */
  writeId: string | null;
  /** Postgres only: the listing's id, what the save toggle saves (W-2v) and the view counter counts (W-2x) on the
   *  new backend. */
  saveKey: string | null;
  title: string;
  description: string;
  images: string[];
  propertyType: string | null;
  offerType: string | null;
  offerGroup: OfferGroup | null;
  advertiserRole: AdvertiserRole | null;
  advertiserName: string;
  /** The advertiser's ratings, their profile's card as the ad's own read carries it (core's advertiserRatings, the owner's
   *  14 Nov 2026); null where none came with the read (Firestore). */
  advertiserRatings: RatingSummary | null;
  /** The advertiser's photo at the start of the «المعلن» row: the detail's own copy of it (core's advertiserImageUrl, S-C3), `""`
   *  for none — and from Firestore, whose page never published the owner's photo. */
  advertiserImageUrl: string;
  priceNegotiable: boolean;
  dealStatus: PropertyDealStatus | null;
  postedAt: Date | null;
  city: string | null;
  district: string | null;
  locationUrl: string;
  /** An older advert's SPL short address, drawn as a row of «المواصفات» («العنوان الوطني», the app's `propertyFacts`): the form
   *  asks none today, but what a publisher gave is shown. `""` for none. */
  nationalAddress: string;
  lat: number | null;
  lng: number | null;
  specs: Record<string, unknown>;
  price: number | null;
  area: number | null;
  /** The ad licence's number: every viewer reads it while the licence is live (REGA; the owner, 18 Nov 2026). */
  adLicenseNumber: string;
  /** `YYYY-MM-DD`, or `""` when none. Whether the licence is live, which a viewer reads as its badge; not drawn. */
  adLicenseExpiry: string;
  /** A broker's FAL is current: the server's MARK (0484), never the number — a FAL number is no viewer's (the owner, 13
   *  and 18 Nov 2026), so the view does not carry one. Drawn as the official «فال» beside «المعلن» (a6d676a3). */
  falVerified: boolean;
  /** The publisher's account is verified through النفاذ الوطني, from their public profile read through this ad (the app's
   *  `_publisherProfile.nafathVerified`): the official «نفاذ» beside «المعلن» (a6d676a3). False when the profile is not
   *  read: a Firestore page, the owner's own ad off the board (the door answers live ads only), a read that failed. */
  publisherNafath: boolean;
  /** The publisher's account is verified (kPublicVerified, «حساب موثق»), from the same profile: the last chip. */
  publisherVerified: boolean;
  /** An extra licence is given (its issuer's badge): a mark; its number is no viewer's either. */
  extraLicensed: boolean;
  /** The licence questions whose answers hold a number (LICENCE_SPEC_BADGES), in the catalogue's order: each reads as its
   *  badge, and its answer is taken out of `specs`, so the number reaches no page. */
  specLicences: string[];
  hasDisputes: boolean;
  rightsNotes: string;
  views: number | null;
  reportedPhone: string;
  /** Why an ad the board does not show is shown — to its owner, on the new backend; null on a public page. */
  hidden: { status: PropertyHiddenStatus; reviewNote: string } | null;
}

/**
 * Why an ad the board does not show is not shown, in the owner's label's order (`ownerStatusOf`): the review, the deal,
 * the licence or the ad's own run, then the owner's pause. The licence and the run, which the label calls
 * «منتهي الصلاحية» alike, the remedy tells apart — a new licence, or an edit sent back for review, whose approval
 * starts a new run. Both come BEFORE the pause because the worker's `retire_expired_properties` switches a lapsed ad
 * off too, and switching it back on cannot cure either (see `ownerStatusOf`). `held` is one none of those explains: on
 * the new backend, a suspended owner's (`owner_visible`), which no client reads.
 */
export type PropertyHiddenStatus = "pending" | "rejected" | "closed" | "paused" | "lapsed" | "ended" | "held";

export function whyPropertyHidden(p: Property, now = Date.now()): PropertyHiddenStatus {
  if (p.status === "rejected") return "rejected";
  if (p.status === "pending") return "pending";
  if (p.dealStatus === "closed") return "closed";
  if (isLicenceExpired(p, now)) return "lapsed";
  if (isRunEnded(p, now)) return "ended";
  if (!p.isActive) return "paused";
  return "held";
}

/** The banner's sentence over the owner's hidden ad; the licence's is «عقاراتي»'s own notice. */
export const PROPERTY_HIDDEN_NOTICE: Record<PropertyHiddenStatus, string> = {
  pending: "هذا الإعلان قيد المراجعة ولا يظهر للزوار بعد",
  rejected: "هذا الإعلان مرفوض ولا يظهر للزوار",
  closed: "تم بيع أو تأجير هذا الإعلان فلا يظهر للزوار",
  paused: "هذا الإعلان متوقف مؤقتًا ولا يظهر للزوار",
  lapsed: "انتهت صلاحية ترخيص هذا الإعلان فتوقف عرضه — أصدر ترخيصًا جديدًا من منصة الهيئة العامة للعقار ثم جدّد الإعلان.",
  ended: "انتهت مدة عرض هذا الإعلان فتوقف ظهوره — عدّله وأعد إرساله للمراجعة ليُعرض من جديد.",
  held: "هذا الإعلان لا يظهر للزوار الآن",
};

const ROLES: readonly AdvertiserRole[] = ["owner", "broker", "agent"];
const GROUPS: readonly OfferGroup[] = ["sale", "rent", "wanted", "other"];
const DEALS: readonly PropertyDealStatus[] = ["available", "reserved", "closed"];
const oneOf = <T extends string>(allowed: readonly T[], v: string | null | undefined): T | null =>
  v !== null && v !== undefined && (allowed as readonly string[]).includes(v) ? (v as T) : null;
const given = (s: string | null | undefined): string | null => (s === null || s === undefined || s.trim() === "" ? null : s);
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * The licence questions of a type whose answers hold a number, in the catalogue's order (property_page.dart's
 * `_specLicenceBadges`), and the specs without those answers: a viewer reads each as its badge and never its number
 * (the owner, 13 Nov 2026). A question answered with no digit («لا يوجد») stays as written. The badges walk what the
 * advert is asked (`askedFields`, as the app's do): an answer kept under a question its offer no longer asks, or under
 * «رقم رخصة البئر» once «بئر» is no longer yes, is no badge — and its number still leaves the specs.
 */
export function licenceSpecsOf(
  propertyType: string | null, offerType: string | null, specs: Record<string, unknown>,
): { specs: Record<string, unknown>; specLicences: string[] } {
  const isLicence = (key: string) => Object.hasOwn(LICENCE_SPEC_BADGES, key) && licenceNumberGiven(specs[key]);
  const spec = propertyType ? typeSpec(propertyType) : undefined;
  const specLicences = spec ? askedFields(spec, offerType ?? "", specs).map((f) => f.key).filter(isLicence) : [];
  const kept: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(specs)) if (!isLicence(key)) kept[key] = value;
  return { specs: kept, specLicences };
}

/** Whether the ad licence is live: a `YYYY-MM-DD` lapses at the start of that day in Riyadh, as core's
 *  `properties_live` and the app's `isLicenceExpiredAt` turn; none is lapsed. A wanted ad has none to be live. */
export function adLicenceLive(v: Pick<PropertyDetailView, "offerGroup" | "adLicenseExpiry">, now = Date.now()): boolean {
  if (v.offerGroup === "wanted" || !/^\d{4}-\d{2}-\d{2}$/.test(v.adLicenseExpiry)) return false;
  return Date.parse(`${v.adLicenseExpiry}T00:00:00+03:00`) > now;
}

/**
 * The chips a viewer reads in the licences' place, in the app's order (property_page.dart's `badges`): «إعلان موثّق» while
 * the ad licence is live, the extra licence's issuer, then each licence the specs hold — none repeating the extra
 * licence's (the tourism one reads as the daily rent's own, so an advert holding both shows it once) — and last the
 * publisher's «حساب موثق» from their profile. The FAL and the publisher's Nafath are no chips since a6d676a3: each is the
 * official badge beside «المعلن» (`falVerified`, `publisherNafath`).
 */
export function licenceBadgesOf(v: PropertyDetailView, now = Date.now()): { key: string; label: string }[] {
  return withAdLicenceBadge(v.adLicenseNumber.trim() !== "" && adLicenceLive(v, now), otherLicenceBadges(v));
}

/** Every chip but the ad licence's, in the app's order: what an advert's page draws whatever its ad licence is doing. */
export function otherLicenceBadges(
  v: Pick<PropertyDetailView, "offerType" | "extraLicensed" | "specLicences" | "publisherVerified">,
): { key: string; label: string }[] {
  const badges: { key: string; label: string }[] = [];
  const extra = v.extraLicensed ? extraLicenceBadge(v.offerType) : null;
  if (extra !== null) badges.push({ key: "extra", label: extra });
  for (const key of v.specLicences) {
    const label = LICENCE_SPEC_BADGES[key];
    if (label !== extra) badges.push({ key: `spec-${key}`, label });
  }
  if (v.publisherVerified) badges.push({ key: "publisherVerified", label: PUBLISHER_VERIFIED });
  return badges;
}

/** «إعلان موثّق» first while the ad licence is live, then the others. */
export function withAdLicenceBadge(
  licensed: boolean, others: readonly { key: string; label: string }[],
): { key: string; label: string }[] {
  return licensed ? [{ key: "verifiedAd", label: VERIFIED_AD }, ...others] : [...others];
}

/** A Firestore listing, as its page. */
export function detailFromProperty(p: Property): PropertyDetailView {
  const expiry = parseStamp(p.adLicenseExpiry);
  const licences = licenceSpecsOf(given(p.propertyType), given(p.offerType), p.specs);
  return {
    canonicalPath: `/properties/${encodeURIComponent(p.id)}`,
    writeId: p.id,
    saveKey: null,
    title: p.title,
    description: p.description,
    images: p.images,
    propertyType: given(p.propertyType),
    offerType: given(p.offerType),
    offerGroup: oneOf(GROUPS, p.offerGroup),
    advertiserRole: oneOf(ROLES, p.advertiserRole),
    advertiserName: p.ownerName,
    advertiserRatings: null,
    advertiserImageUrl: "",
    priceNegotiable: p.priceNegotiable,
    dealStatus: oneOf(DEALS, p.dealStatus),
    postedAt: parseStamp(p.date),
    city: given(p.city),
    district: given(p.district),
    locationUrl: p.locationUrl,
    nationalAddress: p.nationalAddress,
    lat: p.lat,
    lng: p.lng,
    specs: licences.specs,
    price: p.price > 0 ? p.price : null,
    area: p.area > 0 && hasAreaQuestion(p.propertyType) ? p.area : null,
    adLicenseNumber: p.adLicenseNumber,
    adLicenseExpiry: expiry
      ? `${expiry.getFullYear()}-${pad(expiry.getMonth() + 1)}-${pad(expiry.getDate())}`
      : "",
    // Firestore carries no mark: a FAL or an extra licence given is what the badge said there.
    falVerified: p.falLicenseNumber.trim() !== "",
    extraLicensed: p.extraLicenseNumber.trim() !== "",
    // Firestore reads no profile for its page.
    publisherNafath: false,
    publisherVerified: false,
    specLicences: licences.specLicences,
    hasDisputes: p.hasDisputes,
    rightsNotes: p.rightsNotes,
    views: p.views,
    reportedPhone: p.ownerPhone,
    hidden: null,
  };
}

/** The advert's pin: both numbers or neither, a half pin is no pin (the app's `propertyJsonFromApi` reads the detail's lat and lng so). */
export function pinOf(lat: unknown, lng: unknown): { lat: number | null; lng: number | null } {
  return typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng)
    ? { lat, lng }
    : { lat: null, lng: null };
}

/** A Postgres listing (core's G5), as its page: with its place names, its Firestore id, and its publisher as their public
 *  profile shows them through this ad (core's publicProfile, door `property`; null when it was not read or answered). */
export function detailFromCore(
  d: CoreDetail,
  place: { city: string | null; district: string | null },
  firestoreId: string | null,
  publisher: Pick<PublicProfile, "nafathVerified" | "verified"> | null = null,
): PropertyDetailView {
  const posted = d.postedAt ? new Date(d.postedAt) : null;
  const licences = licenceSpecsOf(given(d.propertyType), given(d.offerType), d.specs);
  return {
    canonicalPath: `/properties/${encodeURIComponent(d.slug ?? d.id)}`,
    writeId: firestoreId,
    saveKey: d.id,
    title: d.title,
    description: d.description,
    images: d.images,
    propertyType: given(d.propertyType),
    offerType: given(d.offerType),
    offerGroup: oneOf(GROUPS, d.offerGroup),
    advertiserRole: oneOf(ROLES, d.advertiserRole),
    advertiserName: d.advertiserName,
    advertiserRatings: d.advertiserRatings ? summaryOf(d.advertiserRatings) : null,
    advertiserImageUrl: d.advertiserImageUrl?.trim() ?? "",
    priceNegotiable: d.priceNegotiable,
    // As the app reads it (`_dealStatusFrom`): trimmed, and absent, blank or unknown «متاح», as core's card reads it.
    dealStatus: dealStatusFromCore(d.dealStatus),
    postedAt: posted && !Number.isNaN(posted.getTime()) ? posted : null,
    city: place.city,
    district: place.district,
    locationUrl: d.locationUrl,
    nationalAddress: d.nationalAddress ?? "",
    ...pinOf(d.lat, d.lng),
    specs: licences.specs,
    price: d.price !== null && d.price > 0 ? d.price : null,
    area: d.area,
    adLicenseNumber: d.adLicenseNumber,
    adLicenseExpiry: d.adLicenseExpiry && /^\d{4}-\d{2}-\d{2}$/.test(d.adLicenseExpiry) ? d.adLicenseExpiry : "",
    // The server's marks (0484): the public detail serves the two numbers as ''.
    falVerified: d.falVerified === true,
    extraLicensed: d.extraLicensed === true,
    publisherNafath: publisher?.nafathVerified === true,
    publisherVerified: publisher?.verified === true,
    specLicences: licences.specLicences,
    hasDisputes: d.hasDisputes,
    rightsNotes: d.rightsNotes,
    // The database's own count (content_view_counts), as the listing's page shows it (rev11's FEATURE REVIEW 27, F-2).
    views: d.views,
    reportedPhone: "",
    hidden: null,
  };
}

/** Which of the page's Firestore-writing widgets a view can support. */
export interface PageWidgets {
  /** Save to a shortlist, and count this view: Firestore by document id, or the API by the listing's id. */
  save: boolean;
  countView: boolean;
  /** The report and block menu: Firestore by document id AND by the owner's login number. */
  report: boolean;
  /** «مراسلة» by the advert (J2 with the property's id; W-14c), on the new backend only: the site's Firebase pages
   *  never offered a conversation from a property. */
  chat: boolean;
}

/**
 * The page decides its widgets here, where a test reaches the decision. In a build for the
 * new backend (`signIn` "api") the save and the view counter are the API's (W-2v, W-2x),
 * by the listing's id, so they stand with `saveKey`: a Firestore page there has no id to
 * save or count. In a Firebase build they stand with the write key, a Postgres page's
 * Firestore id included, as before. The report menu stands with the write key in both. «مراسلة» stands with
 * `saveKey` on the new backend alone: the server finds the advert's publisher from that id (J2 by advert, the owner's
 * rule of 27 Oct 2026), and an advert with no number has it as its one door, as the app's API build offers it.
 */
export function pageWidgets(v: PropertyDetailView, signIn: "api" | "firebase"): PageWidgets {
  const writable = v.writeId !== null;
  return {
    save: signIn === "api" ? v.saveKey !== null : writable,
    countView: signIn === "api" ? v.saveKey !== null : writable,
    report: writable && v.reportedPhone !== "",
    chat: signIn === "api" && v.saveKey !== null,
  };
}
