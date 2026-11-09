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
import { rejectionReasonForAll } from "@/lib/moderation/contentFilter";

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

/**
 * The publisher's own reading of an ad on «إعلاناتي الممولة» (R22-W13-2): AD_STATUS_LABEL alone says «معتمد» for an ad
 * that is paused or whose run has ended, which is the confusion that page exists to clear — the app's
 * my_sponsored_ads_page.dart `_statusLabel`, in its words and its order: THE RUN'S END IS READ BEFORE THE PAUSE. On
 * the new backend the sweep (retire_expired_ads, 0100) switches every ended run off, so read the other way round
 * every ended ad says «متوقف مؤقتًا» beside «إعادة النشر» (the app's did, before its renewal half). `expires`
 * null is a run that never ends. Days left round up, and anything under an hour is one day, as the app's
 * `daysRemaining`: telling somebody whose ad is still running that none are left is wrong in the direction that makes
 * them re-post.
 */
export function myAdStanding(
  status: AdStatus, isActive: boolean, expires: Date | null, now = Date.now(),
): { label: string; ended: boolean } {
  const ended = expires !== null && expires.getTime() <= now;
  if (status !== "approved") return { label: AD_STATUS_LABEL[status], ended };
  if (ended) return { label: "انتهت المدة", ended };
  if (!isActive) return { label: "متوقف مؤقتًا", ended };
  if (expires === null) return { label: "معروض الآن", ended };
  const hours = Math.trunc((expires.getTime() - now) / 3_600_000);
  return { label: `معروض · متبقٍ ${hours <= 0 ? 1 : Math.ceil(hours / 24)} يوم`, ended };
}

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

/** The app's content gate on a sponsored ad (sponsored_ad_form_page.dart's `_validate`): the first refusal among the
 *  title, the details and the price's words, or null. */
export function adTextRefusal(f: { title: string; details: string; price: string }): string | null {
  return rejectionReasonForAll([f.title, f.details, f.price]);
}
