// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A property's own page, as both databases give it (5e).
 *
 * The page used to take the whole Firestore `Property` — forty fields, among them
 * `ownerPhone`, `nationalAddress`, the review state and the status. Core's G5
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
 * `lat`/`lng` are Firestore's too: G5 withholds the coordinate on purpose (G3 publishes
 * pins, with a bbox and a cap), so a Postgres page shows the maps link and no map.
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
 */
import { parseStamp } from "@/lib/models/askedService";
import {
  isLicenceExpired, isRunEnded,
  type AdvertiserRole, type OfferGroup, type Property, type PropertyDealStatus,
} from "@/lib/models/property";
import type { PropertyDetail as CoreDetail } from "../../../../backend/core/src/property-detail.ts";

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
  priceNegotiable: boolean;
  dealStatus: PropertyDealStatus | null;
  postedAt: Date | null;
  city: string | null;
  district: string | null;
  locationUrl: string;
  lat: number | null;
  lng: number | null;
  specs: Record<string, unknown>;
  price: number | null;
  area: number | null;
  adLicenseNumber: string;
  /** `YYYY-MM-DD`, or `""` when none. */
  adLicenseExpiry: string;
  falLicenseNumber: string;
  extraLicenseNumber: string;
  hasDisputes: boolean;
  rightsNotes: string;
  contactPhone: string;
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

/** A Firestore listing, as its page. */
export function detailFromProperty(p: Property): PropertyDetailView {
  const expiry = parseStamp(p.adLicenseExpiry);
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
    priceNegotiable: p.priceNegotiable,
    dealStatus: oneOf(DEALS, p.dealStatus),
    postedAt: parseStamp(p.date),
    city: given(p.city),
    district: given(p.district),
    locationUrl: p.locationUrl,
    lat: p.lat,
    lng: p.lng,
    specs: p.specs,
    price: p.price > 0 ? p.price : null,
    area: p.area > 0 ? p.area : null,
    adLicenseNumber: p.adLicenseNumber,
    adLicenseExpiry: expiry
      ? `${expiry.getFullYear()}-${pad(expiry.getMonth() + 1)}-${pad(expiry.getDate())}`
      : "",
    falLicenseNumber: p.falLicenseNumber,
    extraLicenseNumber: p.extraLicenseNumber,
    hasDisputes: p.hasDisputes,
    rightsNotes: p.rightsNotes,
    contactPhone: p.contactPhone,
    views: p.views,
    reportedPhone: p.ownerPhone,
    hidden: null,
  };
}

/** A Postgres listing (core's G5), as its page: with its place names and its Firestore id. */
export function detailFromCore(
  d: CoreDetail,
  place: { city: string | null; district: string | null },
  firestoreId: string | null,
): PropertyDetailView {
  const posted = d.postedAt ? new Date(d.postedAt) : null;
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
    priceNegotiable: d.priceNegotiable,
    dealStatus: oneOf(DEALS, d.dealStatus),
    postedAt: posted && !Number.isNaN(posted.getTime()) ? posted : null,
    city: place.city,
    district: place.district,
    locationUrl: d.locationUrl,
    lat: null,
    lng: null,
    specs: d.specs,
    price: d.price !== null && d.price > 0 ? d.price : null,
    area: d.area,
    adLicenseNumber: d.adLicenseNumber,
    adLicenseExpiry: d.adLicenseExpiry && /^\d{4}-\d{2}-\d{2}$/.test(d.adLicenseExpiry) ? d.adLicenseExpiry : "",
    falLicenseNumber: d.falLicenseNumber,
    extraLicenseNumber: d.extraLicenseNumber,
    hasDisputes: d.hasDisputes,
    rightsNotes: d.rightsNotes,
    // No number from the new backend (owner, 10 Nov: contact through the app only): core's G5 no longer
    // sends `contactPhone`, and the page draws no call or WhatsApp button for an empty string.
    contactPhone: "",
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
