// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * One thing offered in سوق المواد والمعدات.
 *
 * Replaces `good.ts`, which stored ten fields, one image, and a single boolean
 * called `wasLargeEquipment` for its entire taxonomy. What is here instead is
 * shaped on `property.ts` — same governance, same lifecycle, same liveness
 * gate — because the marketplace has the same problem the property board has:
 * strangers publishing to a public surface.
 *
 * ## Governance
 *
 * Create is pinned to `pending` with the review machinery absent, the seller's
 * edits are forced back through review, and the moderator is confined to the
 * review fields. Nothing appears until it is approved.
 *
 * ## What the old shape could not say, and this can
 *
 * How much of it there is and in what unit; whether it is sold or hired;
 * whether it is new; what it costs *per unit*, which is a different number
 * from what it costs; whether it is delivered. Every one of those is the first
 * question a buyer asks, and none of them had anywhere to live.
 */
import { asBool, asNum, asNullableNum, asString, asStringList } from "./parse";
import { parseStamp } from "./askedService";
import { rejectionReasonForAll } from "@/lib/moderation/contentFilter";
import {
  MAX_SPEC_ENTRIES,
  offerInfo,
  typeSpec,
  groupInfo,
} from "@/lib/generated/listingSchema";

export type ListingStatus = "pending" | "approved" | "rejected";
export type ListingDealStatus = "available" | "reserved" | "sold";
export type ListingOfferGroup = "sale" | "rent" | "wanted";

/**
 * How the price should be read.
 *
 * `''` is the unstated member, and it is load-bearing: it is what lets one
 * rule govern both the migrated listings — which have nothing to say about
 * how their price was meant — and new ones, with no second ruleset and no
 * grandfather branch.
 */
export type PriceUnit =
  | "total"
  | "perUnit"
  | "perHour"
  | "perDay"
  | "perWeek"
  | "perMonth"
  | "";

export type ListingCondition =
  | "new"
  | "likeNew"
  | "used"
  | "refurbished"
  | "scrap"
  | "";

export type DeliveryScope = "none" | "city" | "region" | "kingdom" | "";

export interface Listing {
  id: string;

  // --- who
  ownerPhone: string;
  ownerName: string;
  ownerImageUrl: string;
  contactPhone: string;

  // --- what
  title: string;
  description: string;
  /** The catalogue leaf key. The group is never stored — see the note below. */
  category: string;
  offerType: string;
  offerGroup: ListingOfferGroup;
  condition: ListingCondition;
  brand: string;
  model: string;

  // --- how much
  quantity: number;
  unit: string;
  minOrder: number;
  /** Zero means «السعر عند الطلب», the property board's convention. */
  price: number;
  priceUnit: PriceUnit;
  priceNegotiable: boolean;
  /**
   * The seller's own wording, verbatim, never parsed.
   *
   * «من ٥٠٠ إلى ١٠٠٠», «قابل للتفاوض». The old field was free text and this is
   * where it goes, which is what makes the migration lossless rather than
   * destructive: the number becomes sortable and the sentence survives.
   */
  priceText: string;
  vatIncluded: boolean;

  // --- where
  region: string;
  city: string;
  district: string;
  /** The city plus its region, so ONE array-contains answers both. */
  placeTags: string[];
  lat: number | null;
  lng: number | null;
  locationUrl: string;
  deliveryAvailable: boolean;
  deliveryScope: DeliveryScope;

  // --- the rest
  images: string[];
  specs: Record<string, unknown>;
  date: string;
  expiresAt: string;
  status: ListingStatus;
  dealStatus: ListingDealStatus;
  reviewNote: string;
  reviewedAt: string;
  reviewedBy: string;
  isActive: boolean;
  views: number;
  /**
   * `{sellerPhone}__{date}`, on migrated listings only.
   *
   * The old marketplace put both values in the URL, so 624 live links and
   * every saved-item id are built from them. This is what those resolve
   * through, and it is the reason the migration does not break a bookmark.
   */
  legacySlug: string;
}

/**
 * KEEP IN SYNC with `_Limits` in the Flutter form and `listingFieldsOk()` in
 * `firestore.rules`. ALL THREE MUST AGREE — a client that allows what the
 * rules refuse is a form that fails on submit with no explanation.
 */
export const LISTING_LIMITS = {
  title: 80,
  titleMin: 5,
  description: 2000,
  contact: 20,
  district: 60,
  brand: 40,
  model: 40,
  unit: 24,
  priceText: 40,
  reviewNote: 300,
  legacySlug: 80,
  specs: MAX_SPEC_ENTRIES,
} as const;

export const LISTING_STATUS_LABEL: Record<ListingStatus, string> = {
  pending: "قيد المراجعة",
  approved: "منشور",
  rejected: "مرفوض",
};

export const DEAL_STATUS_LABEL: Record<ListingDealStatus, string> = {
  available: "متاح",
  reserved: "محجوز",
  sold: "تم البيع",
};

export const CONDITION_LABEL: Record<ListingCondition, string> = {
  new: "جديد",
  likeNew: "شبه جديد",
  used: "مستعمل",
  refurbished: "مجدّد",
  scrap: "سكراب",
  "": "",
};

const DELIVERY_LABEL: Record<DeliveryScope, string> = {
  none: "بدون توصيل",
  city: "توصيل داخل المدينة",
  region: "توصيل داخل المنطقة",
  kingdom: "توصيل لجميع المناطق",
  "": "",
};

export const deliveryLabel = (s: DeliveryScope): string => DELIVERY_LABEL[s] ?? "";

/**
 * Whether a listing with this scope delivers at all.
 *
 * `deliveryAvailable` is a stored, indexed field — the board's delivery filter
 * queries it — and `deliveryScope` is what the detail page prints. They are two
 * halves of one fact, so the boolean is DERIVED from the scope and never asked
 * for separately. The publish form used to ask both, and a seller who answered
 * «بدون توصيل» and ticked «التوصيل متاح» got a listing the filter returned and
 * the page contradicted; the indexed half always won.
 *
 * The Dart half is `deliveryAvailableFor` in
 * `mobile-app/lib/data/models/listing_model.dart`. KEEP THE TWO IN SYNC — both
 * forms write the same field of the same document.
 */
export const deliveryAvailableFor = (s: DeliveryScope): boolean =>
  s !== "" && s !== "none";

/**
 * The catalogue's Arabic «الحالة» options, folded onto the stored condition.
 *
 * The seller answers one of seven catalogue options; the board filters on five
 * enum values. This is the fold, and it is lossy on purpose — «مستعمل - ممتاز»
 * and «شبه جديد» are the same thing to a buyer scanning a filter, and «فائض
 * مشروع» is used stock however it got there.
 *
 * Lives here rather than in the form, because a fold that only the form knows
 * is a fold nothing can test. The Dart half is `conditionFromOption` in
 * `mobile-app/lib/data/models/listing_model.dart`; KEEP THE TWO IN SYNC — both
 * forms write the same field of the same document, and a disagreement means
 * the same answer filters differently depending on which one the seller used.
 */
export function conditionFromOption(label: string | undefined): ListingCondition {
  const map: Record<string, ListingCondition> = {
    "جديد": "new",
    "شبه جديد": "likeNew",
    "مستعمل - ممتاز": "likeNew",
    "مستعمل - جيد": "used",
    "مستعمل - يحتاج صيانة": "used",
    "مستعمل": "used",
    "مجدّد": "refurbished",
    "فائض مشروع": "used",
    "سكراب": "scrap",
  };
  return label ? (map[label] ?? "") : "";
}

/** Likewise for «نطاق التوصيل», which the board also filters on. */
export function deliveryScopeFromOption(
  label: string | undefined,
): DeliveryScope {
  const map: Record<string, DeliveryScope> = {
    "بدون توصيل": "none",
    "داخل المدينة": "city",
    "داخل المنطقة": "region",
    "جميع مناطق المملكة": "kingdom",
  };
  return label ? (map[label] ?? "") : "";
}

function statusFrom(v: unknown): ListingStatus {
  const s = asString(v);
  return s === "approved" || s === "rejected" ? s : "pending";
}

/**
 * Where the deal stands, as the app's `_dealStatusFrom` reads it (listing_model.dart), for every reader of a listing —
 * a Firestore document, the seller's own row, and core's card and page (`listingCard.ts`): a word it knows is itself,
 * absent or blank is a listing written before the field existed, for sale, and ANY OTHER WORD is «محجوز». An unknown
 * word is a newer state an older reader does not know yet, and the wrong direction to be wrong in is «متاح»: it shows,
 * marked reserved, and is never presented as available — and never vanishes from the board either (`isLive` drops only
 * `sold`). It read «متاح» here, and nothing at all on core's card.
 */
export function dealStatusFrom(v: unknown): ListingDealStatus {
  const s = asString(v).trim();
  if (s === "available" || s === "reserved" || s === "sold") return s;
  return s === "" ? "available" : "reserved";
}

function offerGroupFrom(v: unknown): ListingOfferGroup {
  const s = asString(v);
  return s === "rent" || s === "wanted" ? s : "sale";
}

function conditionFrom(v: unknown): ListingCondition {
  const s = asString(v);
  return s === "new" || s === "likeNew" || s === "used" ||
    s === "refurbished" || s === "scrap"
    ? s
    : "";
}

function priceUnitFrom(v: unknown): PriceUnit {
  const s = asString(v);
  return s === "total" || s === "perUnit" || s === "perHour" ||
    s === "perDay" || s === "perWeek" || s === "perMonth"
    ? s
    : "";
}

function deliveryScopeFrom(v: unknown): DeliveryScope {
  const s = asString(v);
  return s === "city" || s === "region" || s === "kingdom" || s === "none"
    ? s
    : "";
}

export function listingFromJson(
  e: Record<string, unknown>,
  id: string,
): Listing {
  const specs = e.specs;
  return {
    id,
    ownerPhone: asString(e.ownerPhone),
    ownerName: asString(e.ownerName),
    ownerImageUrl: asString(e.ownerImageUrl),
    contactPhone: asString(e.contactPhone),

    title: asString(e.title),
    description: asString(e.description),
    category: asString(e.category),
    offerType: asString(e.offerType, "sale"),
    offerGroup: offerGroupFrom(e.offerGroup),
    condition: conditionFrom(e.condition),
    brand: asString(e.brand),
    model: asString(e.model),

    quantity: asNum(e.quantity),
    unit: asString(e.unit),
    minOrder: asNum(e.minOrder),
    price: asNum(e.price),
    priceUnit: priceUnitFrom(e.priceUnit),
    priceNegotiable: asBool(e.priceNegotiable),
    priceText: asString(e.priceText),
    vatIncluded: asBool(e.vatIncluded),

    region: asString(e.region),
    city: asString(e.city),
    district: asString(e.district),
    placeTags: asStringList(e.placeTags),
    lat: asNullableNum(e.lat),
    lng: asNullableNum(e.lng),
    locationUrl: asString(e.locationUrl),
    deliveryAvailable: asBool(e.deliveryAvailable),
    deliveryScope: deliveryScopeFrom(e.deliveryScope),

    images: asStringList(e.images),
    specs:
      specs && typeof specs === "object" && !Array.isArray(specs)
        ? (specs as Record<string, unknown>)
        : {},
    date: asString(e.date),
    expiresAt: asString(e.expiresAt),
    status: statusFrom(e.status),
    dealStatus: dealStatusFrom(e.dealStatus),
    reviewNote: asString(e.reviewNote),
    reviewedAt: asString(e.reviewedAt),
    reviewedBy: asString(e.reviewedBy),
    isActive: asBool(e.isActive, true),
    views: asNum(e.views),
    legacySlug: asString(e.legacySlug),
  };
}

/**
 * Whether this listing may be shown at all.
 *
 * The single gate, as `isLive` is for properties. `expiresAt` errs OPEN when
 * it cannot be parsed — a malformed date must not unpublish approved content,
 * and the migrated listings carry stamps written by an older build. There is
 * no licence to err closed on here; a bag of cement needs no REGA number.
 */
export function isLive(l: Listing, now = Date.now()): boolean {
  if (l.status !== "approved" || !l.isActive) return false;
  if (l.dealStatus === "sold") return false;
  if (isRunEnded(l, now)) return false;
  return true;
}

/**
 * Whether the listing's own run is over (`expiresAt`, set at the approval) — a predicate of its own, as the property's
 * is, so the seller's label reads the board's definition rather than a copy of it. Errs OPEN, per `isLive`.
 */
export function isRunEnded(l: Pick<Listing, "expiresAt">, now = Date.now()): boolean {
  const expires = parseStamp(l.expiresAt);
  return expires !== null && expires.getTime() <= now;
}

/**
 * The seller's notice under an approved, unsold listing whose run is over, and the banner over its page: what to do
 * about it. No day count, by the owner's answer (1 Nov 2026): the moderator picks the next run's length at the
 * approval (14, 30, 90 or 180 days), so «ليعمل 90 يوماً أخرى», the app's words, was false three times in four.
 */
export const RUN_ENDED_NOTICE = "انتهت مدة عرض هذا الإعلان فتوقف ظهوره في السوق — عدّله وأعد إرساله ليُعرض من جديد.";

/**
 * How a seller's own listing is labelled on «عروضي في السوق», and whether its run is over.
 *
 * The review, the sale, then a run that has ended («منتهي الصلاحية»), then the seller's pause («متوقف مؤقتاً»), and
 * «منشور» only of a listing `isLive` keeps. `runEnded` is the notice under the card (RUN_ENDED_NOTICE): approved, not
 * sold, and its run over — switched on or not. `runOver` is the pause switch's, without the sale's exclusion: approved
 * and its run over, sold or not, and there is no switch (rev22's F1 on PILL-SIBLINGS). Switching it on cannot bring it
 * back — the API refuses it, `run_ended` — and a sold listing past its run offered one that answered 200 and was undone
 * at the next sweep.
 *
 * THE RUN BEFORE THE PAUSE, because `is_active` has two writers on the new backend: the seller's pause, and the
 * worker's `retire_expired_listings`, which switches an ended listing off within one interval (300 s by default) to
 * keep the board's indexes small. Read pause-first, as both halves once read it, a swept listing said «متوقف مؤقتاً»
 * and offered «استئناف», which answered 200 and was undone at the next sweep (rev11, PILL-SIBLINGS: a loop, measured).
 * Switching it back on cannot bring a listing whose run is over back; an edit sent for review can, so the run is the
 * cause to name. The app's ListingStatusPill reads the same order (PILL-SIBLINGS, the app's half).
 */
/** The seller's pill for a run that has ended, and for their own pause: the app's ListingStatusPill (listing_card.dart). */
export const RUN_ENDED_LABEL = "منتهي الصلاحية";
export const PAUSED_LABEL = "متوقف مؤقتاً";

export interface SellerStatus {
  label: string;
  tone: "live" | "rejected" | "other";
  runEnded: boolean;
  runOver: boolean;
}

export function sellerStatusOf(l: Listing, now = Date.now()): SellerStatus {
  const runOver = l.status === "approved" && isRunEnded(l, now);
  const runEnded = runOver && l.dealStatus !== "sold";
  const label =
    l.status !== "approved"
      ? LISTING_STATUS_LABEL[l.status]
      : l.dealStatus === "sold"
        ? DEAL_STATUS_LABEL.sold
        : runEnded
          ? RUN_ENDED_LABEL
          : !l.isActive
            ? PAUSED_LABEL
            : LISTING_STATUS_LABEL.approved;
  const tone =
    l.status === "approved" && label === LISTING_STATUS_LABEL.approved
      ? "live"
      : l.status === "rejected"
        ? "rejected"
        : "other";
  return { label, tone, runEnded, runOver };
}

export const typeLabel = (l: Listing): string =>
  typeSpec(l.category)?.label ?? l.category;

export const groupOf = (l: Listing): string | undefined =>
  typeSpec(l.category)?.group;

export const familyOf = (l: Listing): string | undefined =>
  groupInfo(groupOf(l) ?? "")?.family;

export const offerLabel = (l: Listing): string =>
  offerInfo(l.offerType)?.label ?? "";

/**
 * The price, as a person reads it.
 *
 * Three cases, in order of what the seller actually told us: their own words
 * if they wrote any, then a number with the unit it is per, then «عند الطلب».
 * The old marketplace only had the first and could not sort by it.
 */
export function priceLabel(l: Listing): string {
  if (l.priceText.trim()) return l.priceText.trim();
  if (l.price <= 0) return "السعر عند الطلب";
  const n = Math.trunc(l.price).toLocaleString("en-US");
  switch (l.priceUnit) {
    case "perUnit":
      return l.unit ? `${n} ريال / ${l.unit}` : `${n} ريال`;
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

/**
 * The one scan line on a card: «٥٠ طن · جديد · توصيل داخل المنطقة».
 *
 * A hand-picked handful, not a walk of the catalogue — the card has one line
 * and the detail page is where every answer is replayed.
 */
export function metaLine(l: Listing): string {
  const parts: string[] = [];
  if (l.quantity > 0) {
    parts.push(l.unit ? `${l.quantity} ${l.unit}` : `${l.quantity}`);
  }
  if (l.condition) parts.push(CONDITION_LABEL[l.condition]);
  else if (l.brand) parts.push(l.brand);
  if (l.deliveryAvailable && l.deliveryScope && l.deliveryScope !== "none") {
    parts.push(deliveryLabel(l.deliveryScope));
  }
  return parts.join(" · ");
}

/** The app's content gate on a listing's public fields (listing_form_page.dart, its last step): the first refusal
 *  among the title, the description, the brand, the model and the district, or null. */
export function listingTextRefusal(f: {
  title: string; description: string; brand: string; model: string; district: string;
}): string | null {
  return rejectionReasonForAll([f.title, f.description, f.brand, f.model, f.district]);
}
