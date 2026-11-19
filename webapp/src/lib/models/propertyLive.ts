// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * What of an advert's page changes while it is open (property_page.dart's readAgain, 290645dd: «a price, a photograph or
 * a closed deal changed since shows»): its price and whether it is negotiable, its deal, its photos, its ad licence. The
 * page is one cached page for every visitor (ISR), so these live in the advert's island
 * (components/properties/PropertyLive.tsx), which reads them again when the page is shown again: the visitor's own read
 * first, then the public one, as the app reads an advert handed in whole. Each read's body is taken here as the page's
 * own model takes it, so the island draws what a fresh render of the page would.
 *
 * The ad licence is carried as the number the page draws — while the licence is live, and `""` otherwise — decided when
 * it is read, never as its expiry: the expiry is the moderators' (the owner, 13 and 18 Nov 2026), and a lapsed licence's
 * number is no viewer's, so neither travels to the browser with the page.
 */
import { photosOnce } from "@/lib/data/myPropertyDetail";
import type { OfferGroup, PropertyDealStatus } from "@/lib/models/property";
import { dealStatusFromCore } from "@/lib/models/propertyCard";
import { adLicenceLive, type PropertyDetailView } from "@/lib/models/propertyDetail";

/** The advert's fields that change while its page is open. */
export interface PropertyLive {
  /** Null for none (a price of 0 is none, as the page reads it). */
  price: number | null;
  priceNegotiable: boolean;
  dealStatus: PropertyDealStatus | null;
  images: string[];
  /** The ad licence's number while the licence is live (REGA: every viewer reads it), `""` otherwise. */
  adLicence: string;
}

/** The ad licence's number to draw: while it is live, else none. */
function drawnLicence(number: string, offerGroup: OfferGroup | null, expiry: string, now: number): string {
  const n = number.trim();
  return n !== "" && adLicenceLive({ offerGroup, adLicenseExpiry: expiry }, now) ? n : "";
}

/** The page's own fields, as the server draws them at `now`. */
export const liveOf = (
  v: Pick<PropertyDetailView, "price" | "priceNegotiable" | "dealStatus" | "images" | "adLicenseNumber" | "adLicenseExpiry" | "offerGroup">,
  now = Date.now(),
): PropertyLive => ({
  price: v.price,
  priceNegotiable: v.priceNegotiable,
  dealStatus: v.dealStatus,
  images: v.images,
  adLicence: drawnLicence(v.adLicenseNumber, v.offerGroup, v.adLicenseExpiry, now),
});

/** Whether two readings draw the same page. */
export function sameLive(a: PropertyLive, b: PropertyLive): boolean {
  return a.price === b.price && a.priceNegotiable === b.priceNegotiable && a.dealStatus === b.dealStatus
    && a.adLicence === b.adLicence && a.images.length === b.images.length && a.images.every((src, i) => src === b.images[i]);
}

const GROUPS: readonly OfferGroup[] = ["sale", "rent", "wanted", "other"];
const oneOf = <T extends string>(set: readonly T[], raw: unknown): T | null => (set.includes(raw as T) ? (raw as T) : null);
const day = (raw: unknown): string => (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : "");
const price = (raw: unknown): number | null => (typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : null);
const record = (json: unknown): Record<string, unknown> | null =>
  json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : null;

/** The fields both reads carry under the same names. */
function liveFrom(d: Record<string, unknown>, images: string[], now: number): PropertyLive {
  return {
    price: price(d.price),
    priceNegotiable: d.priceNegotiable === true,
    // As the page reads it (detailFromCore, the app's `_dealStatusFrom`), so a word it does not know redraws nothing.
    dealStatus: dealStatusFromCore(d.dealStatus),
    images,
    adLicence: drawnLicence(String(d.adLicenseNumber), oneOf(GROUPS, d.offerGroup), day(d.adLicenseExpiry), now),
  };
}

/** The public read's body (core's propertyById, GET /properties/:id), as detailFromCore takes it; null for a body that is not one. */
export function liveFromPublic(json: unknown, now = Date.now()): PropertyLive | null {
  const d = record(json);
  if (!d || !Array.isArray(d.images) || typeof d.adLicenseNumber !== "string") return null;
  return liveFrom(d, d.images.filter((src): src is string => typeof src === "string"), now);
}

/** The owner's own read (core's myProperty, GET /me/properties/:id), as ownPropertyDetail takes it: the photos by address,
 *  a repeated address once; null for a body that is not one. */
export function liveFromMine(json: unknown, now = Date.now()): PropertyLive | null {
  const m = record(json);
  if (!m || !Array.isArray(m.photos) || typeof m.adLicenseNumber !== "string") return null;
  const photos = m.photos.flatMap((raw) => {
    const p = record(raw);
    return p && typeof p.url === "string" ? [{ uploadId: typeof p.uploadId === "string" ? p.uploadId : null, url: p.url }] : [];
  });
  return liveFrom(m, photosOnce(photos).map((p) => p.url), now);
}
