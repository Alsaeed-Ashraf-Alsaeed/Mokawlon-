// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A sponsored announcement, ported from
 * `mobile-app/lib/data/models/sponsored_ad_model.dart`.
 *
 * `sponsoredAds` is the one collection with no back catalogue — it did not
 * exist before the build that publishes to it — which is why the deployed rules
 * could require a session there while every other collection still could not.
 * So this is the strictest-governed document in the database:
 *
 *   create  isOwner(publisherPhone), status pinned to 'pending', and
 *           views/reviewNote/reviewedAt/reviewedBy must be absent entirely
 *   update  the author may touch only `isActive`, or edit and return to
 *           'pending'; a moderator may touch only the four review fields; any
 *           reader may increment `views` and nothing else
 *   delete  the author or a moderator
 *
 * An author can therefore never approve their own ad, and — because an edit
 * forces `status` back to 'pending' — never publish something innocuous, wait
 * for the badge, and rewrite the text underneath it.
 */
import { asBool, asNum, asString, asStringList } from "./parse";
import { parseStamp } from "./askedService";

export type AdKind = "offering" | "seeking";
export type AdStatus = "pending" | "approved" | "rejected";

export interface SponsoredAd {
  id: string;
  title: string;
  details: string;
  kind: AdKind;
  publisherPhone: string;
  publisherName: string;
  publisherImageUrl: string;
  contactPhone: string;
  location: string;
  services: string[];
  /** Semantically numeric, stored as text — same as a listing's price. */
  price: string;
  images: string[];
  date: string;
  expiresAt: string;
  status: AdStatus;
  reviewNote: string;
  reviewedAt: string;
  reviewedBy: string;
  /** Absent field means running. */
  isActive: boolean;
  views: number;
}

const kindFrom = (v: unknown): AdKind =>
  asString(v) === "seeking" ? "seeking" : "offering";

/** A stored status as one of the three; anything else is waiting for review. */
export const statusFrom = (v: unknown): AdStatus => {
  const s = asString(v);
  return s === "approved" || s === "rejected" ? s : "pending";
};

export function adFromJson(
  e: Record<string, unknown>,
  id: string,
): SponsoredAd {
  return {
    id,
    title: asString(e.title),
    details: asString(e.details),
    kind: kindFrom(e.kind),
    publisherPhone: asString(e.publisherPhone),
    publisherName: asString(e.publisherName),
    publisherImageUrl: asString(e.publisherImageUrl),
    contactPhone: asString(e.contactPhone),
    location: asString(e.location),
    services: asStringList(e.services),
    price: asString(e.price),
    images: asStringList(e.images),
    date: asString(e.date),
    expiresAt: asString(e.expiresAt),
    status: statusFrom(e.status),
    reviewNote: asString(e.reviewNote),
    reviewedAt: asString(e.reviewedAt),
    reviewedBy: asString(e.reviewedBy),
    isActive: asBool(e.isActive, true),
    views: Math.trunc(asNum(e.views)),
  };
}

/** Ceilings from `_Limits` in `sponsored_ad_form_page.dart`. The rules enforce
 *  the same numbers, and the two must not drift: a form accepting more produces
 *  a publish that fails at the last step with nothing useful to say. */
export const AD_LIMITS = {
  title: 80,
  details: 1500,
  price: 40,
  location: 60,
  publisherName: 120,
  publisherImageUrl: 800,
  contactPhone: 20,
  services: 3,
  images: 4,
  reviewNote: 300,
} as const;

export const AD_STATUS_LABEL: Record<AdStatus, string> = {
  pending: "قيد المراجعة",
  approved: "معتمد",
  rejected: "مرفوض",
};

export const AD_KIND_LABEL: Record<AdKind, string> = {
  offering: "أقدّم خدمة",
  seeking: "أبحث عن خدمة",
};

/**
 * Whether an ad should appear on a public surface.
 *
 * Approved, switched on, and not past its own expiry. `expiresAt` is a
 * `DateTime.now().toString()` string like every other date in this database —
 * space-separated, not ISO-8601, and written on a Riyadh clock — so it goes
 * through `parseStamp`, which knows both of those things, rather than to
 * `new Date()` to be read in whatever zone the server happens to run in.
 *
 * An unparseable expiry keeps the ad live: the alternative is silently
 * unpublishing something a moderator approved because of a malformed field.
 */
export function isLive(ad: SponsoredAd, now = Date.now()): boolean {
  if (ad.status !== "approved" || !ad.isActive) return false;
  const expires = parseStamp(ad.expiresAt);
  return expires === null ? true : expires.getTime() > now;
}
