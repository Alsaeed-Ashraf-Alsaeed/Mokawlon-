// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A sponsored advert's own page, as both databases give it (9b) — the ads twin of
 * `listingDetail.ts` and `requestDetail.ts`, whose headers argue the shape.
 *
 * The page took the whole Firestore `SponsoredAd` and the PUBLISHER's user document: the
 * publisher card linked `/contractor/<publisher's phone>`, fell back to that number for a
 * name, and the report menu was keyed by it — a prop crossing into a client component, so
 * in the page source. Core's I2 has no publisher at all (`ads.ts`: an advertiser is
 * identified by the advert, never by an account). So both databases map INTO this shape,
 * the page reads nothing else, and the key list is pinned, literally, in `ad-card.test.ts`.
 *
 * ## The one number the page carries
 *
 * `contactPhone`: the number the advertiser typed into the advert so that people would ring
 * it — never the publisher's login number. FIRESTORE ONLY since 10 Nov 2026: the owner decided
 * that contact is through the app only, so core's I2 carries no number and `adDetailFromCore`
 * sets `""`. And THE PAGE DRAWS IT NOWHERE since W-P of the closed-chats plan (13 Nov 2026), on
 * either build: no call and no WhatsApp button, «مراسلة» by the advert instead, as the app's.
 *
 * NO LOGIN NUMBER AND NO PUBLISHER, BY OWNER DECISION (BC, 19 September 2026). The live page
 * ships the publisher's LOGIN number (the publisher link and the report menu), and F7 (17
 * September) answered "shown until the advertiser turns it off". Asked whether the new page
 * should show it too, the owner answered "keep": the typed contact number, and no login
 * number, no name and no publisher card. F7's switches still come with the account screens.
 *
 * ## What only a Firestore page carries, until the write flip
 *
 *  - `publisher`: the publisher's card and its phone address. On Postgres there is none.
 *  - `reportKey`: the publisher's phone, which the report menu writes Firestore by.
 *
 * ## What only a Postgres page carries
 *
 *  - `advertKey`: the advert's id on the new backend, which the page asks the advert's owner-only read by (I9), so that
 *    its publisher is shown no way to reach themselves (PRE-2, the owner's rule of 2 Nov 2026). An advert's id, never a
 *    person's, as the listing's and the property's pages carry theirs. `null` on Firestore.
 *
 * ## What neither carries
 *
 * The maps link core's I2 publishes: the Firestore page never showed one, and a page does
 * not gain a field because the other database offers it.
 */
import { AD_KIND_LABEL, type SponsoredAd } from "./sponsoredAd";
import { parseStamp } from "./askedService";
import type { UserModel } from "./user";
import type { ApiResult } from "@/lib/api/client";
import { adPriceOf, kindLabelOf, stampOf } from "./adCard";
import type { AdDetail as CoreDetail } from "../../../../backend/core/src/ads.ts";
import type { MyAd } from "../../../../backend/core/src/ad-write.ts";

export interface AdDetailView {
  /** The page's own path, which is also its canonical URL. */
  canonicalPath: string;
  title: string;
  details: string;
  kindLabel: string;
  postedAt: Date | null;
  price: string | null;
  place: string | null;
  trades: string[];
  images: string[];
  /** The advertiser's published number (Firestore only), `''` when none. The page draws it nowhere (W-P). */
  contactPhone: string;
  /** Firestore only: the publisher's card. */
  publisher: { name: string; imageUrl: string; href: string } | null;
  /** Firestore only: what the report menu writes by. */
  reportKey: { publisherPhone: string; adId: string } | null;
  /** Postgres only: the advert's id, what its owner-only read is asked by (PRE-2). */
  advertKey: string | null;
  /**
   * Only on its owner's own page of an advert off the board (`ownAdDetail`): the app's `_ownerStatusLine`, saying why
   * nobody else sees it. Absent on every public page.
   */
  ownerLine?: string;
  /** Only there too: the advert's id, what its owner's «حذف» withdraws (the app's `_canDelete`). */
  ownerAdId?: string;
  /** Only there too: how many have opened it (MyAd.views), the app's `_facts` chip for its owner (`ad.views > 0`). */
  ownerViews?: number;
}

const given = (s: string | null | undefined): string | null =>
  (s === null || s === undefined || s.trim() === "" ? null : s.trim());

/** A Firestore advert, as the live page showed it, with its publisher when they are a contractor. */
export function detailFromAd(a: SponsoredAd, publisher: UserModel | null): AdDetailView {
  return {
    canonicalPath: `/ads/${encodeURIComponent(a.id)}`,
    title: a.title,
    details: a.details,
    kindLabel: AD_KIND_LABEL[a.kind],
    postedAt: parseStamp(a.date),
    price: given(a.price),
    place: given(a.location),
    trades: a.services,
    images: a.images,
    contactPhone: a.contactPhone,
    publisher: publisher
      ? {
          name: publisher.name || a.publisherName || publisher.phone,
          imageUrl: publisher.imageUrl,
          href: `/contractor/${encodeURIComponent(publisher.phone)}`,
        }
      : null,
    reportKey: a.publisherPhone ? { publisherPhone: a.publisherPhone, adId: a.id } : null,
    advertKey: null,
  };
}

/**
 * A Postgres advert (core's I2), as its page: with its trade labels and its place.
 *
 * Reads only what the page shows. I2 also carries the ids, the place ids, the typed
 * district, the expiry, the cover (the gallery has it) and the maps link; none is copied.
 * The link is the SLUG, the id when a row has none.
 */
export function adDetailFromCore(d: CoreDetail, names: { trades: string[]; place: string | null }): AdDetailView {
  return {
    canonicalPath: `/ads/${encodeURIComponent(d.slug ?? d.id)}`,
    title: d.title,
    details: d.details,
    kindLabel: kindLabelOf(d.kind),
    postedAt: stampOf(d.postedAt),
    price: adPriceOf(d.price, d.priceText),
    place: names.place,
    trades: names.trades,
    images: d.images,
    // Core's I2 has no number since the owner's decision of 10 Nov ("the contact should be through the app only"), and
    // the page's call and WhatsApp buttons are drawn only for a non-empty number: on this backend they never are.
    contactPhone: "",
    publisher: null,
    reportKey: null,
    advertKey: d.id,
  };
}

/**
 * The owner's line on their own advert's page, sponsored_ad_page.dart's `_ownerStatusLine`, in its words and its order:
 * the review first (pending, refused with or without the moderator's note), then for an approved advert the run's end,
 * the pause, and the days left (rounded up, anything under an hour one day, as «إعلاناتي»'s myAdStanding; none when the
 * run never ends). Anything but approved or refused reads as pending, as the app's status does.
 */
export function ownerAdLine(
  a: { status: string; reviewNote: string; isActive: boolean; expiresAt: string | null }, now = Date.now(),
): string {
  if (a.status === "rejected") {
    return a.reviewNote.trim() === ""
      ? "لم يتم اعتماد هذا الإعلان. يمكنك تعديله وإعادة إرساله."
      : `لم يتم اعتماد هذا الإعلان: ${a.reviewNote}`;
  }
  if (a.status !== "approved") return "هذا إعلانك، وهو قيد المراجعة. سيظهر للمستخدمين بعد اعتماده.";
  const expires = a.expiresAt ? stampOf(a.expiresAt) : null;
  if (expires && expires.getTime() <= now) return "انتهت مدة عرض هذا الإعلان.";
  if (!a.isActive) return "هذا إعلانك، وهو متوقف مؤقتًا ولا يظهر للمستخدمين.";
  if (!expires) return "هذا إعلانك، وهو معروض الآن في الصفحة الرئيسية.";
  const hours = Math.trunc((expires.getTime() - now) / 3_600_000);
  const days = hours <= 0 ? 1 : Math.ceil(hours / 24);
  return `هذا إعلانك، وهو معروض الآن. متبقٍ ${days} يومًا.`;
}

/**
 * The owner's line on a LIVE advert's public page, from what the visitor's browser heard (`askIfMine`): the owner-only
 * read of the advert (GET /me/ads/:id, core's myAd_ — the read `ownAdDetail` makes in-process) answers 200 with the
 * advert for its owner alone, and 404 for anybody else's, the same as for an advert that never existed. The page is one
 * cached page for every visitor, so the line is drawn in the browser on that answer, as the app's page draws its
 * `_ownerNote` once the server's word says the advert is the viewer's. Anything but the owner's 200 with an advert's
 * standing in it is no line.
 */
export function ownerLineOfRead(r: ApiResult<unknown>, now = Date.now()): string | null {
  if (!r.ok || r.status !== 200 || !r.data || typeof r.data !== "object") return null;
  const a = r.data as Record<string, unknown>;
  if (typeof a.status !== "string" || typeof a.isActive !== "boolean") return null;
  return ownerAdLine({
    status: a.status,
    reviewNote: typeof a.reviewNote === "string" ? a.reviewNote : "",
    isActive: a.isActive,
    expiresAt: typeof a.expiresAt === "string" ? a.expiresAt : null,
  }, now);
}

/**
 * The signed-in owner's own advert, off the board (core's myAd_, I9 — the API's GET /me/ads/:id), as its page: what the
 * app's SponsoredAdPage shows its owner through `mineDetail` (sponsored_ad_page.dart `_isMine || _mineOnServer`). Its
 * address is its id, which the owner followed; the line says why nobody else sees it. NO DOORS: no `advertKey`, so the
 * page counts no view and draws no «مراسلة», report, block or takedown on it — the page is its owner's alone. Each
 * photo once, in its order.
 */
export function ownAdDetail(m: MyAd, names: { trades: string[]; place: string | null }, now = Date.now()): AdDetailView {
  return {
    canonicalPath: `/ads/${encodeURIComponent(m.id)}`,
    title: m.title,
    details: m.details,
    kindLabel: kindLabelOf(m.kind),
    postedAt: stampOf(m.postedAt),
    price: adPriceOf(m.price, m.priceText),
    place: names.place,
    trades: names.trades,
    images: [...new Set(m.photos.map((p) => p.url))],
    contactPhone: "",
    publisher: null,
    reportKey: null,
    advertKey: null,
    ownerLine: ownerAdLine(m, now),
    ownerAdId: m.id,
    ownerViews: m.views,
  };
}

/**
 * How many have opened a LIVE advert, for its owner, from what their browser heard (`askIfMine`, the read
 * `ownerLineOfRead` reads): MyAd.views on the owner's 200. Anything else is 0, which draws no chip, as the app's `_facts`
 * draws «N مشاهدة» for the advert's owner alone and only once somebody has opened it (`_isMine && ad.views > 0`).
 */
export function viewsOfRead(r: ApiResult<unknown>): number {
  if (!r.ok || r.status !== 200 || !r.data || typeof r.data !== "object") return 0;
  const views = (r.data as Record<string, unknown>).views;
  return typeof views === "number" && Number.isFinite(views) && views > 0 ? Math.trunc(views) : 0;
}

/**
 * The owner's «حذف» on their advert's page, sponsored_ad_page.dart's `_delete`, in its words: the button (its tooltip),
 * the question (`showConfirmDialog`'s title, message and confirmText, and the dialog's own «إلغاء»), and the done toast.
 * A failure nothing names is the page's `otherwise`, «إعلاناتي»'s DELETE_FAILED (myAdEngine.ts), the same words.
 */
export const OWN_AD_DELETE = {
  label: "حذف",
  title: "حذف الإعلان",
  body: "سيتم حذف هذا الإعلان نهائيًا. لا يمكن التراجع عن هذا الإجراء.",
  confirm: "حذف",
  cancel: "إلغاء",
  done: "تم حذف الإعلان",
} as const;
