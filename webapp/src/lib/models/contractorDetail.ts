// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A contractor's own page, as both databases give it (8c) — the contractor twin of
 * `requestDetail.ts` and `propertyDetail.ts`, whose headers argue the shape.
 *
 * The page took the whole Firestore `UserModel`, whose id IS the phone. That number was the
 * page's address, its heading when the contractor had no name, and the key of six widgets
 * that write Firestore: the review form, the reply under each review, the lead counter
 * around the call buttons, the chat button, the save heart and the report menu. And each
 * written review carried its AUTHOR's phone into the reply widget, a client component, so
 * every reviewer's number was serialised into the page.
 *
 * Core's C2 has no address phone and no reviewer phone. So both databases map INTO this
 * shape, the page reads nothing else, and the key list is pinned, literally, in
 * `contractor-detail.test.ts`.
 *
 * ## The one number the page does carry
 *
 * `phone` is the contractor's business contact, and THE PAGE DRAWS IT NOWHERE since W-P of the
 * closed-chats plan (13 Nov 2026), on either build: no call or WhatsApp button and no structured
 * `telephone`, «مراسلة» instead (the owner, 10 Nov 2026: contact is through the app only). It was
 * public by owner decision (AQ, 14 September 2026; C2's header). On the new
 * platform it is ON the page and never IN the address (18 September 2026), and the switch a
 * contractor will get decides whether it is shown at all; until that switch exists it is
 * shown, as the live page shows it (F7's pattern: shown until they turn it off).
 *
 * WHICH NUMBER (batch 15, owner decision BE): on Postgres, C2 publishes the contractor's
 * typed contact number only once it is PROVED by a code sent to it, and the login number
 * until then; `whatsapp` is the proved WhatsApp number, else `phone`. Firestore has one
 * number per user, so there both are that number.
 *
 * ## What only a Firestore page carries, until the write flip
 *
 *  - `writeKey`: the phone the six widgets are keyed by. `null` on Postgres, and
 *    `pageActions` below is where the page asks which widgets a view can support.
 *  - `ReviewView.raterKey`: the reviewer's phone, for the reply widget. The live page
 *    publishes it and is not changed: only the new version matters (owner, 17 September).
 *    Postgres has no reviewer phone to publish.
 *  - `verificationLine`'s in-between states, «قيد المراجعة» and «مرفوض». Core publishes only
 *    whether a contractor is verified: pending is between them and the platform.
 *
 * ## What only a Postgres page carries
 *
 *  - `saveKey`: the contractor's account id, what the save toggle saves while visitors sign in
 *    on the new backend (W-2u: L2 and L3 by the API's own id), who the review form reviews
 *    there (W-6a: B7 and F1), and whose reply widget it is (W-6b: B1 and F3). The directory's API answers it
 *    to anybody, and the page's own address falls back to it when there is no slug. `null` on
 *    Firestore.
 *  - `allReviews`: the link to every review (B2), when there are more than the six the page draws. On Firestore the
 *    page keeps drawing the twelve it reads, with no link: that build goes whole (owner, 9 November 2026), and its
 *    list would be a second reader of a collection nothing else will read.
 */
import {
  earnedRating, isVerified, respondsFast, responseLabel, VERIFICATION_LABEL, type UserModel,
} from "./user";
import { parseStamp } from "./askedService";
import { portfolioOf } from "./project";
import type { Review } from "./review";
import { cardStarsOf, cardStarsShareLine, fastResponse, labelOf, riyadhDay } from "./contractorCard";
import type { ContractorDetail as CoreDetail } from "../../../../backend/core/src/contractor-detail.ts";
import type { PortfolioItem as CoreWork, Review as CoreReview } from "../../../../backend/core/src/contractor-reviews.ts";
import { allReviewsLink, REVIEWS_ON_PROFILE } from "./allReviews";
import { tally, type RatingTally } from "./ratings";
import { allWorksLink } from "./allWorks";

export interface ContractorDetailView {
  /** The page's own path, which is also its canonical URL. */
  canonicalPath: string;
  /** The heading: the name, «مقاول» when there is none on Postgres. */
  name: string;
  imageUrl: string;
  verified: boolean;
  /** Verified through النفاذ الوطني: the official «نفاذ» under the name (the owner, 19 Nov 2026; each_worker_page.dart,
   *  a6d676a3). A mark, never a number. */
  nafathVerified: boolean;
  /** The line under the contact rail: «حساب موثّق …» or the state it is in. */
  verificationLine: string;
  /** The city as a person reads it, or `null` when none is known. */
  city: string | null;
  rating: { value: number; count: number } | null;
  /** The overall rating and every rating's count (core's ContractorDetail.overall, 0456): the ratings card at the top of the page,
   *  the one rating the page draws (each_worker_page.dart's PublicRatingsCard; the owner, 15 Nov 2026). Null off Postgres: no card. */
  overall: RatingTally | null;
  /** Where the card goes: the contractor's ratings, through the door their slug opens (`by-contractor`); null without one. */
  ratingsPath: string | null;
  /** The key «إعلانات المقاول» is read by: the contractor's slug, the thing the door `contractor` opens (each_worker_page.dart
   *  mounts PublicListsSection only for a contractor with a slug); null without one, and off Postgres. */
  listsKey: string | null;
  /** «خلال ساعة»…, or `null` below the evidence floor. */
  response: string | null;
  respondsFast: boolean;
  joinedAt: Date | null;
  /** Trade labels, primary first. The first is the one the related rail and the quote link use. */
  trades: string[];
  aboutMe: string;
  /** The contractor's business contact, `''` when none. The page draws it nowhere since W-P (contact through the app only). */
  phone: string;
  /** A proved WhatsApp number, else `phone`. Drawn nowhere since W-P, as `phone`. */
  whatsapp: string;
  portfolio: PortfolioView[];
  /** How many works there are in all; the strip may show fewer. */
  portfolioTotal: number;
  /** Postgres only: «عرض كل الأعمال (N)» and where it goes, when there are works past the shelf (B2). */
  allWorks: { href: string; label: string } | null;
  jobsDone: number;
  /** The rate as the contractor wrote it, `''` when none. */
  hourlyRate: string;
  reviews: ReviewView[];
  /** Postgres only: «عرض كل التقييمات (N)» and where it goes, when there are reviews past the ones drawn (B2). */
  allReviews: { href: string; label: string } | null;
  /** Firestore only: the phone the page's six Firestore-writing widgets are keyed by. */
  writeKey: { phone: string } | null;
  /** Postgres only: the contractor's account id, what the save toggle saves on the new backend (W-2u). */
  saveKey: string | null;
}

export interface PortfolioView {
  imageUrl: string;
  title: string;
  note: string;
  when: Date | null;
  /** How many pictures the project holds (PORTFOLIO-GALLERY, 0365): 1 on Firestore, where a project is one picture. */
  photoCount: number;
  /** Postgres only: the project's own page (C8, `/ideas/<id>`), which draws its album. Firestore's projects have no
   *  id to address one by. */
  href: string | null;
}

export interface ReviewView {
  id: string;
  raterName: string;
  raterImageUrl: string;
  rate: number;
  body: string;
  when: Date | null;
  reply: string | null;
  /** Firestore only: the reviewer's phone, which the reply widget is keyed by. */
  raterKey: string | null;
}

/** Which of the page's Firestore-writing widgets a view can support. */
export interface PageActions {
  /** The review form, the reply under each review, the lead counter, chat, save, report, the invitation to quote. */
  review: boolean;
  reply: boolean;
  leadCounter: boolean;
  chat: boolean;
  save: boolean;
  report: boolean;
  invite: boolean;
}

/**
 * The page decides its widgets here, where a test reaches the decision. All six write
 * Firestore keyed by the contractor's phone, so all six stand or fall with the write key.
 * The call and WhatsApp LINKS are not widgets: they are the number itself, and stay. In a
 * build for the new backend (`signIn` "api") the save is the API's instead (W-2u), and so are
 * the review form (W-6a, B7 and F1) and the reply (W-6b, F3), each by the contractor's id, so they stand with
 * `saveKey`: a Firestore page there has no id to address, and a Postgres page in a Firebase
 * build no document. So does the lead counter (W-8k): the API's C9 tells the contractor, by their id. And the
 * invitation to quote (W-8l), which exists on the new backend only: the site never had it on Firebase, and no new
 * Firestore writer is added now — the app's InviteToBidSheet, by the contractor's id (0345). And «مراسلة» (W-14c):
 * J2 by the contractor's account, as the app's API build opens it from the profile.
 */
export function pageActions(v: ContractorDetailView, signIn: "api" | "firebase"): PageActions {
  const writable = v.writeKey !== null;
  return {
    review: signIn === "api" ? v.saveKey !== null : writable, reply: signIn === "api" ? v.saveKey !== null : writable,
    leadCounter: signIn === "api" ? v.saveKey !== null : writable,
    chat: signIn === "api" ? v.saveKey !== null : writable, save: signIn === "api" ? v.saveKey !== null : writable,
    report: signIn === "api" ? v.saveKey !== null : writable,
    invite: signIn === "api" && v.saveKey !== null,
  };
}

/** The message's first line (each_worker_page.dart's `_shareProfile`). */
export const SHARE_INTRO = "مقاول ننصح به من تطبيق مقاولون:";

/**
 * What «مشاركة» on a contractor's page sends: the app's WhatsApp message (each_worker_page.dart's `_shareProfile`, ca314bb9),
 * line for line, beside the page's link. Composed from what the page shows: no read, and no number (the owner, 10 Nov 2026:
 * contact is through the app only), so the name is the page's heading and never the phone a Firestore page falls back to.
 * Up to three trades with «، » between them, the city, and the card's stars in words.
 */
export function contractorShareText(
  v: Pick<ContractorDetailView, "name" | "trades" | "city" | "overall" | "rating" | "writeKey">,
): string {
  const name = (v.writeKey && v.name === v.writeKey.phone ? "" : v.name.trim()) || "مقاول";
  const lines = [SHARE_INTRO, "", `الاسم: ${name}`];
  const trades = v.trades.map((s) => s.trim()).filter((s) => s !== "");
  if (trades.length > 0) lines.push(`التخصص: ${trades.slice(0, 3).join("، ")}`);
  const city = v.city?.trim() ?? "";
  if (city !== "") lines.push(`المنطقة: ${city}`);
  const stars = cardStarsShareLine(cardStarsOf({
    ratingCount: v.rating?.count ?? 0, ratingAvg: v.rating?.value ?? null, overall: v.overall ?? undefined,
  }));
  if (stars !== null) lines.push(stars);
  return lines.join("\n");
}

/** A Firestore contractor, as their page: the live page's content, keys and all. */
export function detailFromUser(u: UserModel, reviews: readonly Review[]): ContractorDetailView {
  return {
    canonicalPath: `/contractor/${encodeURIComponent(u.phone)}`,
    // The live page's own fallback, kept on the live path.
    name: u.name || u.phone,
    imageUrl: u.imageUrl,
    verified: isVerified(u.verificationStatus),
    nafathVerified: u.nafathVerified,
    verificationLine: isVerified(u.verificationStatus)
      ? "حساب موثّق — تم التحقق من هويته."
      : `حالة التوثيق: ${VERIFICATION_LABEL[u.verificationStatus]}`,
    city: u.location ? u.location : null,
    rating: earnedRating(u),
    overall: null,
    ratingsPath: null,
    listsKey: null,
    response: responseLabel(u),
    respondsFast: respondsFast(u),
    joinedAt: parseStamp(u.date),
    trades: u.services,
    aboutMe: u.aboutMe,
    phone: u.phone,
    whatsapp: u.phone,
    portfolio: portfolioOf(u.projects).map((p) => ({
      imageUrl: p.imageUrl, title: p.name, note: p.comment, when: parseStamp(p.date), photoCount: 1, href: null,
    })),
    portfolioTotal: portfolioOf(u.projects).length,
    allWorks: null,
    jobsDone: u.jobsDone.length,
    hourlyRate: u.hourlyRate.trim(),
    reviews: reviews.map((r) => ({
      id: r.id, raterName: r.raterName, raterImageUrl: r.raterImageUrl, rate: r.rate, body: r.body,
      when: parseStamp(r.date), reply: r.reply ? r.reply : null, raterKey: r.raterPhone,
    })),
    allReviews: null,
    writeKey: { phone: u.phone },
    saveKey: null,
  };
}

/**
 * A Postgres contractor (core's C2) with their reviews (C3), as their page: with the trade
 * labels, primary first, and the city's name. The page draws the first six reviews of the C3 page it holds, and links
 * to the rest when it holds more or C3 has another page (`reviewsNext`, its cursor), as the app's profile does.
 *
 * Reads only what the page shows. C2 also carries the ids, the region, the service areas,
 * the rate in halalas, and each work's trades and city; none is copied. Its Nafath flag is,
 * since the page draws the official «نفاذ» under the name (a6d676a3). The link is the SLUG, the id when a row has none.
 */
export function contractorDetailFromCore(
  d: CoreDetail, reviews: readonly CoreReview[], names: { trades: string[]; city: string | null },
  reviewsNext: string | null = null,
): ContractorDetailView {
  const minutes = d.avgResponseMinutes;
  const canonicalPath = `/contractor/${encodeURIComponent(d.slug ?? d.id)}`;
  return {
    canonicalPath,
    name: d.name.trim() || "مقاول",
    imageUrl: d.imageUrl,
    verified: d.verified,
    nafathVerified: d.nafathVerified === true,
    verificationLine: d.verified
      ? "حساب موثّق — تم التحقق من هويته."
      : `حالة التوثيق: ${VERIFICATION_LABEL.unverified}`,
    city: names.city,
    rating: d.ratingCount > 0 && d.ratingAvg !== null && d.ratingAvg > 0
      ? { value: d.ratingAvg, count: d.ratingCount } : null,
    overall: tally(d.overall),
    ratingsPath: d.slug ? `/contractor/${encodeURIComponent(d.slug)}/reviews` : null,
    listsKey: d.slug ? d.slug : null,
    response: labelOf(minutes),
    respondsFast: fastResponse(minutes),
    joinedAt: riyadhDay(d.joinedAt),
    trades: names.trades,
    aboutMe: d.aboutMe,
    // NO NUMBER FROM THE NEW BACKEND (owner, 10 Nov: contact through the app only). Core's C2 no longer
    // sends `phone` or `whatsapp`, and a body that did (an older server) is still not read: the page
    // draws no call or WhatsApp button and no `telephone` for an empty string.
    phone: "",
    whatsapp: "",
    portfolio: d.portfolio.map(workFromCore),
    portfolioTotal: d.portfolioTotal,
    allWorks: allWorksLink(canonicalPath, d.portfolioTotal, d.portfolio.length),
    jobsDone: d.jobsDoneCount,
    hourlyRate: d.hourlyRateText.trim(),
    reviews: reviews.slice(0, REVIEWS_ON_PROFILE).map(reviewFromCore),
    allReviews: allReviewsLink(canonicalPath, d.ratingCount, reviews.length, reviewsNext),
    writeKey: null,
    saveKey: d.id,
  };
}

/**
 * One of core's works, as the page draws it: on the profile's shelf (C2's first twelve) and on the list of every work
 * (C4), which carry the same fields.
 */
export function workFromCore(p: Pick<CoreWork, "id" | "imageUrl" | "title" | "note" | "completedOn" | "photos">): PortfolioView {
  return {
    imageUrl: p.imageUrl, title: p.title, note: p.note, when: riyadhDay(p.completedOn ?? ""),
    photoCount: Math.max(1, p.photos?.length ?? 1), href: `/ideas/${encodeURIComponent(p.id)}`,
  };
}

/** One of core's reviews (C3), as the page draws it: on the profile, and on the list of every review. */
export function reviewFromCore(r: CoreReview): ReviewView {
  return {
    id: r.id,
    raterName: r.raterName,
    // Core publishes no reviewer photo: the placeholder, as for a Firestore review without one.
    raterImageUrl: "",
    rate: r.rate,
    body: r.body,
    when: stamp(r.writtenAt),
    reply: r.reply,
    raterKey: null,
  };
}

/** A `timestamptz` as core sends it (ISO, or Postgres's own spelling), or null. */
function stamp(raw: string): Date | null {
  if (!raw) return null;
  const d = new Date(raw.includes("T") ? raw : raw.replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Trade ids in the order the page lists them: the primary first, then by ordinal. */
export function tradeOrder(trades: readonly { tradeId: number; ordinal: number; isPrimary: boolean }[]): number[] {
  return [...trades]
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.ordinal - b.ordinal)
    .map((t) => t.tradeId);
}
