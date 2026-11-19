// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHAT AN ACCOUNT'S RATINGS ARE MADE OF, as the app draws them (S-R; the owner, 12 Nov 2026): three kinds, projects, properties and
// goods, each a count and an average, and the OVERALL, the average of the kinds that have a rating (the owner, 14 Nov 2026: «any user
// should have three ratings and the over all rating is the average of the three»). The server counts every number (core's
// ratings.ts); nothing here computes one, except the projects tab's per-criterion bars over the ratings in hand, as the app's
// ReviewCriteriaSummary does. The words are the app's (ratings_summary_model.dart, profile_rating_card.dart, ratings_page.dart,
// my_ratings_api.dart, review_widgets.dart), copied, never retyped.
import type { ApiError } from "@/lib/api/wire";
import { ratingsCounted } from "@/lib/arabicCount";
import { REVIEW_CRITERIA, type ReviewCriterion } from "@/lib/models/reviewCompose";
import type {
  RatingItem as CoreRatingItem, RatingKind, RatingSummary, RatingTally,
} from "../../../../backend/core/src/ratings.ts";

export type { RatingKind, RatingSummary, RatingTally };

/** The three kinds, in the order the app's tabs and the card's rows draw them. */
export const RATING_KINDS: readonly RatingKind[] = ["project", "property", "good"];

/** Each kind's words: the tab and the card's row («المشاريع»), the line of an empty tab, and the little label over a rating. */
export const KIND_WORDS: Readonly<Record<RatingKind, { plural: string; emptyLine: string; single: string }>> = {
  project: { plural: "المشاريع", emptyLine: "لا توجد تقييمات للمشاريع بعد", single: "مشروع" },
  property: { plural: "العقارات", emptyLine: "لا توجد تقييمات للعقارات بعد", single: "عقار" },
  good: { plural: "السلع", emptyLine: "لا توجد تقييمات للسلع بعد", single: "سلعة" },
};

/** «تقييم المشاريع»: a kind's number where it is drawn alone, and the line under a kind's tab. */
export const ratingOf = (kind: RatingKind): string => `تقييم ${KIND_WORDS[kind].plural}`;

/** The profile's ratings card (profile_rating_card.dart). */
export const CARD_WORDS = {
  title: "التقييمات",
  none: "لا توجد تقييمات بعد",
  overall: "التقييم العام",
  kindNone: "لا توجد بعد",
} as const;

/** The ratings page (ratings_page.dart, my_ratings_api.dart). */
export const RATINGS_WORDS = {
  title: "تقييماتي",
  all: "الكل",
  none: "لا توجد تقييمات بعد",
  overall: "التقييم العام",
  more: "عرض المزيد",
  retry: "إعادة المحاولة",
  replyDone: "تم نشر ردك",
  yourReply: "ردّك",
  criteriaTitle: "تفاصيل تقييم المشاريع",
  loadFailed: "تعذر تحميل التقييمات، حاول مرة أخرى",
  replyFailed: "تعذر نشر الرد، حاول مرة أخرى",
  alreadyReplied: "سبق أن رددت على هذا التقييم",
  gone: "لم يعد هذا التقييم متاحًا",
} as const;

/** A rating as a Facebook comment, and the box that answers it (review_widgets.dart's ReviewTile and ReviewReplySheet). */
export const TILE_WORDS = {
  reply: "رد على التقييم",
  noName: "عميل",
  sheetTitle: (name: string) => `ردك على تقييم ${name}`,
  sheetNote: "يظهر ردك تحت التقييم لكل من يزور ملفك، ولا يمكن تعديله بعد الإرسال.",
  sheetHint: "اشرح وجهة نظرك بهدوء — الردود الهادئة تُقنع.",
  send: "نشر الرد",
  sending: "جارٍ الإرسال…",
} as const;

/** «من 7 تقييمات»: how many ratings the overall is made of, under its stars (ratings_page.dart's RatingsOverallCard). */
export const overallCountLine = (n: number): string => `من ${ratingsCounted(n, { afterPreposition: true })}`;

/** A tab and its count: «الكل (12)», «المشاريع (3)» (ratings_page.dart's _Tabs). */
export const tabLabel = (kind: RatingKind | null, count: number): string =>
  `${kind ? KIND_WORDS[kind].plural : RATINGS_WORDS.all} (${count})`;

/** Under a kind's tab, beside its stars and average: «تقييم المشاريع · 3» (ratings_page.dart's _KindLine). */
export const kindLine = (kind: RatingKind, count: number): string => `${ratingOf(kind)} · ${count}`;

/** The standing note under a contractor's ratings card, shown to everybody (each_worker_page.dart's _reviewRule). Here and not in
 *  the page, which Next.js lets export only its own fields. */
export const REVIEW_RULE = "لا يمكن التقييم إلا لعميل قَبِل عرض هذا المقاول على مشروعه، ومرة واحدة لكل مشروع.";

/** The way from a profile's ratings card to every rating (public_profile_page.dart's kPublicRatingsOpen). */
export const RATINGS_OPEN = "عرض كل التقييمات";

/** A person's public ratings page (public_profile_page.dart's publicRatingsPage): «تقييمات {name}», answers under «رد {name}». */
export const publicRatingsTitle = (name: string): string => `تقييمات ${name}`;
export const publicReplyLabel = (name: string): string => `رد ${name}`;

/** The most code points of the one answer, per kind: the server's maxLength on each reply route (300 a project's, 400 the others). */
export const REPLY_MAX: Readonly<Record<RatingKind, number>> = { project: 300, property: 400, good: 400 };

/** A kind's count and average as the app reads them (KindRating.parse): a count not a whole number is none, an average outside
 *  one to five is no number to draw. */
export function tally(t: Partial<RatingTally> | null | undefined): RatingTally {
  const count = typeof t?.count === "number" && Number.isFinite(t.count) && t.count >= 0 ? Math.trunc(t.count) : 0;
  if (count === 0) return { count: 0, avg: null };
  const avg = typeof t?.avg === "number" && t.avg >= 1 && t.avg <= 5 ? t.avg : null;
  return { count, avg };
}

export const NO_RATINGS: RatingSummary = {
  overall: { count: 0, avg: null }, project: { count: 0, avg: null }, property: { count: 0, avg: null }, good: { count: 0, avg: null },
};

/** The summary as served, each block read by [tally]; none served is no ratings. */
export function summaryOf(s: Partial<RatingSummary> | null | undefined): RatingSummary {
  if (!s) return NO_RATINGS;
  return { overall: tally(s.overall), project: tally(s.project), property: tally(s.property), good: tally(s.good) };
}

/** A tally with something to draw: a count and an average. */
export const isRated = (t: RatingTally): t is { count: number; avg: number } => t.count > 0 && t.avg !== null;

/** One decimal, as the app's `toStringAsFixed(1)`. */
export const oneDecimal = (n: number): string => n.toFixed(1);

/** A criterion's score: a half is a half («4.5»), a whole star a whole number («4»). */
export const criterionScore = (n: number): string => (n === Math.round(n) ? n.toFixed(0) : n.toFixed(1));

/** The day an instant falls on in Riyadh, `YYYY-MM-DD`, as the app's riyadhDay; empty for nothing readable. */
export function riyadhDayOf(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** One rating as the page draws it. */
export interface RatingView {
  kind: RatingKind;
  id: string;
  /** What was rated: its kind's word and its title, the tile's top line. */
  kindLabel: string;
  title: string;
  rate: number;
  body: string;
  writtenAt: string;
  day: string;
  reply: string;
  replyDay: string;
  raterName: string;
  raterImageUrl: string;
  /** A project rating's scores, in the app's order; none for the others. */
  criteria: { key: ReviewCriterion; label: string; score: number }[];
}

/** The server's item, or null for one not to draw (my_ratings_api.dart's RatingItem.tryParse): a kind this build does not know, no
 *  id, or stars outside one to five. */
export function ratingView(r: CoreRatingItem): RatingView | null {
  if (!RATING_KINDS.includes(r.kind) || typeof r.id !== "string" || r.id === "") return null;
  if (typeof r.rate !== "number" || !(r.rate >= 1 && r.rate <= 5)) return null;
  const reply = (r.reply ?? "").trim();
  return {
    kind: r.kind,
    id: r.id,
    kindLabel: KIND_WORDS[r.kind].single,
    title: (r.title ?? "").trim(),
    rate: r.rate,
    body: (r.body ?? "").trim(),
    writtenAt: r.writtenAt,
    day: riyadhDayOf(r.writtenAt),
    reply,
    replyDay: reply ? riyadhDayOf(r.repliedAt) : "",
    raterName: (r.raterName ?? "").trim() || TILE_WORDS.noName,
    raterImageUrl: (r.raterImageUrl ?? "").trim(),
    criteria: REVIEW_CRITERIA.flatMap((c) => {
      const v = (r.criteria as Partial<Record<string, unknown>> | undefined)?.[c.key];
      return typeof v === "number" && v >= 1 && v <= 5 ? [{ key: c.key, label: c.label, score: v }] : [];
    }),
  };
}

/** Whether the rated person may answer it: not answered yet (every kind has a route to answer by since S-G2). */
export const canReply = (r: Pick<RatingView, "reply" | "kind">): boolean => r.reply === "" && REPLY_MAX[r.kind] !== undefined;

/** «تفاصيل تقييم المشاريع»: each criterion averaged over the project ratings in hand, criteria nobody scored left out (the app's
 *  ReviewCriteriaSummary over the page). */
export function criteriaAverages(items: readonly RatingView[]): { key: ReviewCriterion; label: string; avg: number }[] {
  return REVIEW_CRITERIA.flatMap((c) => {
    const scores = items.filter((i) => i.kind === "project").flatMap((i) => i.criteria.filter((s) => s.key === c.key).map((s) => s.score));
    return scores.length === 0 ? [] : [{ key: c.key, label: c.label, avg: scores.reduce((a, b) => a + b, 0) / scores.length }];
  });
}

/** The sentence for an answer that failed (my_ratings_api.dart's ratingReplyFailureText): the refusals the route gives by name
 *  first, then the network in the API's words, then the page's own. */
export function replyFailureText(e: ApiError, networkLine: string): string {
  if (e.code === "conflict" && e.reason === "already_replied") return RATINGS_WORDS.alreadyReplied;
  if (e.code === "not_found") return RATINGS_WORDS.gone;
  if (e.code === "network") return networkLine;
  return RATINGS_WORDS.replyFailed;
}

/** A kind named in a URL's `?kind=`, or null for «الكل» and for anything else. */
export function kindFrom(raw: string | string[] | undefined): RatingKind | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v === "project" || v === "property" || v === "good" ? v : null;
}
