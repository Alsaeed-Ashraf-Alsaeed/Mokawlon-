// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «العروض على هذا المشروع» and «العرض المقبول», the customer's two offer pages (the app's 01541695, 22b6aef7 and 6ebdb435,
 * publisher side): what an offer is called, how the offers are ordered and marked, and the words both pages say.
 *
 * Ported from `mobile-app/lib/data/models/quote_comparison.dart` (QuoteSort, QuoteSummary, sortApplications),
 * `applications_section.dart` (offerStandingWord, the offer card's doors), `quotes/offer_card_parts.dart` (OfferStars,
 * the count), `quotes/quote_widgets.dart` (the marks), `request/budget_chip.dart` (BudgetVerdict),
 * `quotes/accepted_offer_band.dart` and the two pages' own constants. The words are the Dart's, word for word, and
 * `projectOffers.test.ts` holds each to its Dart line.
 *
 * AN OFFER NEVER EXPIRES (6ebdb435; the owner, 16 Nov 2026, first-hand: «the offer should never expire»): the app's
 * `isActionableAt(now) => isLive`. These pages judge by {@link offerLive}, so «قبول» stays on every pending offer however
 * old, whatever validity window an older form asked.
 */
import { arabicCount } from "@/lib/arabicCount";
import { hasBreakdown, hasPeriod, hasPrice, visitsOver, type Application } from "./application";
import { riyadhToday } from "./quoteTerms";
import { priceTalkMove } from "./priceTalk";

/** An offer on the customer's own project, with what design C draws beside the quote (0456, 0479). */
export interface ProjectOffer extends Application {
  /** The contractor's overall stars, one to five with one decimal, or null with none yet (0456's `overall`). */
  contractorRating: number | null;
  /** How many ratings it is made of; 0 with none. */
  contractorRatingCount: number;
  /** The board's fair score «الأفضل تقييماً» orders by (0456 `rating_fair`); never drawn. Null with no rating. */
  contractorFair: number | null;
  /** Turned out by the customer's hire of another quote (0479's `lost_to_hire_at`): «لم يُختر», not «مرفوض». */
  lostToHire: boolean;
  /** The contractor's public page's address (D11's `contractor.slug`, which the API's QUOTE_ROW publishes): «الملف». */
  contractorSlug: string;
}

/** An offer read by a build that carries none of design C's extras (Firebase's): no stars, nothing lost to a hire. */
export const asProjectOffer = (a: Application): ProjectOffer =>
  ({ contractorRating: null, contractorRatingCount: 0, contractorFair: null, lostToHire: false, contractorSlug: "", ...a });

/** «الملف»: the contractor's public page (the app's EachWorkerPage), or null with no address to open it by. */
export const contractorHref = (a: Pick<ProjectOffer, "contractorSlug" | "contractorId">): string | null => {
  const slug = a.contractorSlug.trim();
  if (slug !== "") return `/contractor/${encodeURIComponent(slug)}`;
  // By the account itself where it has no slug yet (accounts.slug may be null): the contractor page answers an account's
  // id, and sends it on to the slug once there is one (contractorPagePostgres.ts, `matchedBy`).
  const account = (a.contractorId ?? "").trim();
  return account === "" ? null : `/contractor/${encodeURIComponent(account)}`;
};

/** Whether the customer can still act on the offer: pending or accepted, however old (the app's isActionableAt). */
export const offerLive = (a: Pick<Application, "status">): boolean => a.status === "pending" || a.status === "approved";

/** A quote a hire of another turned out (the app's `notPicked`): rejected, and by the hire. */
export const notPicked = (a: Pick<ProjectOffer, "status" | "lostToHire">): boolean => a.status === "rejected" && a.lostToHire;

/** Whether the contractor has a rating to draw and to rank by (the app's `contractorRated`). */
export const contractorRated = (a: Pick<ProjectOffer, "contractorRating" | "contractorRatingCount">): boolean =>
  a.contractorRating !== null && a.contractorRatingCount > 0;

/** The app's QuoteSort, in its order: the menu lists them so. */
export type QuoteSort = "newest" | "cheapest" | "fastest" | "bestRated";
export const QUOTE_SORTS: readonly QuoteSort[] = ["newest", "cheapest", "fastest", "bestRated"];
export const QUOTE_SORT_LABEL: Record<QuoteSort, string> = {
  newest: "الأحدث",
  cheapest: "الأقل سعرًا",
  fastest: "الأسرع تنفيذًا",
  bestRated: "الأفضل تقييماً",
};

/** What the live offers add up to (the app's QuoteSummary): only offers that carry a value count toward it. */
export interface QuoteSummary {
  total: number;
  quotedCount: number;
  lowestPrice: number;
  highestPrice: number;
  shortestDurationDays: number;
  breakdownCount: number;
  ratedCount: number;
  bestFair: number | null;
  timedCount: number;
}

export const EMPTY_SUMMARY: QuoteSummary = {
  total: 0, quotedCount: 0, lowestPrice: 0, highestPrice: 0, shortestDurationDays: 0, breakdownCount: 0, ratedCount: 0,
  bestFair: null, timedCount: 0,
};

/** Folds the offers into one summary (the app's QuoteSummary.of): a withdrawn or rejected offer is history, not a bid. */
export function quoteSummary(offers: readonly ProjectOffer[]): QuoteSummary {
  const s = { ...EMPTY_SUMMARY };
  for (const a of offers) {
    if (!offerLive(a)) continue;
    s.total++;
    if (hasPrice(a)) {
      if (s.quotedCount === 0 || a.price < s.lowestPrice) s.lowestPrice = a.price;
      if (a.price > s.highestPrice) s.highestPrice = a.price;
      s.quotedCount++;
    }
    if (hasBreakdown(a)) s.breakdownCount++;
    if (a.durationDays > 0) {
      s.timedCount++;
      if (s.shortestDurationDays === 0 || a.durationDays < s.shortestDurationDays) s.shortestDurationDays = a.durationDays;
    }
    if (contractorRated(a) && a.contractorFair !== null) {
      s.ratedCount++;
      if (s.bestFair === null || a.contractorFair > s.bestFair) s.bestFair = a.contractorFair;
    }
  }
  return s;
}

/** Whether «ترتيب» changes anything: two live offers to rank by at least one order (the app's `canSort`). */
export const canSort = (s: QuoteSummary): boolean => s.quotedCount >= 2 || s.timedCount >= 2 || s.ratedCount >= 2;

/** Whether the price marks mean something: two priced live offers (the app's `isComparable`). */
export const isComparable = (s: QuoteSummary): boolean => s.quotedCount >= 2;

/**
 * The offers in `sort`'s order, the caller's list untouched (the app's sortApplications): the accepted offer first; an
 * offer the customer can no longer act on under every live one, and a withdrawn one last of all, under the refused and the
 * turned-out ones, in every order (the owner, 23 Nov 2026, first-hand: «you have to list them at the end of the user publisher
 * offers page they should be in the buttom»); one missing the field sorted on after those that carry it, never dropped; ties
 * newest first, so the order is total and stable.
 */
export function sortOffers<T extends ProjectOffer>(offers: readonly T[], sort: QuoteSort): T[] {
  return [...offers].sort((a, b) => {
    if ((a.status === "approved") !== (b.status === "approved")) return a.status === "approved" ? -1 : 1;
    if (offerLive(a) !== offerLive(b)) return offerLive(a) ? -1 : 1;
    if ((a.status === "withdrawn") !== (b.status === "withdrawn")) return a.status === "withdrawn" ? 1 : -1;
    if (sort === "cheapest") {
      if (hasPrice(a) !== hasPrice(b)) return hasPrice(a) ? -1 : 1;
      if (hasPrice(a) && a.price !== b.price) return a.price - b.price;
    } else if (sort === "fastest") {
      const ta = a.durationDays > 0;
      const tb = b.durationDays > 0;
      if (ta !== tb) return ta ? -1 : 1;
      if (ta && a.durationDays !== b.durationDays) return a.durationDays - b.durationDays;
    } else if (sort === "bestRated") {
      const fa = contractorRated(a) ? a.contractorFair : null;
      const fb = contractorRated(b) ? b.contractorFair : null;
      if ((fa !== null) !== (fb !== null)) return fa !== null ? -1 : 1;
      if (fa !== null && fb !== null && fa !== fb) return fb - fa;
    }
    return b.date < a.date ? -1 : b.date > a.date ? 1 : 0;
  });
}

/** One mark an offer has earned, in the order the sort names them (the app's QuoteLine `_marks`). */
export type OfferMark = "cheapest" | "fastest" | "bestRated";
export const OFFER_MARK_LABEL: Record<OfferMark, string> = {
  cheapest: "الأقل سعرًا",
  fastest: "الأسرع",
  bestRated: "الأفضل تقييماً",
};

/** The marks of `a` against the whole list's `summary` (EMPTY_SUMMARY for a page of more: no mark). */
export function offerMarks(a: ProjectOffer, s: QuoteSummary): OfferMark[] {
  if (!offerLive(a)) return [];
  const marks: OfferMark[] = [];
  if (isComparable(s) && hasPrice(a) && a.price === s.lowestPrice) marks.push("cheapest");
  if (isComparable(s) && a.durationDays > 0 && a.durationDays === s.shortestDurationDays) marks.push("fastest");
  if (s.ratedCount >= 2 && contractorRated(a) && a.contractorFair !== null && a.contractorFair === s.bestFair) {
    marks.push("bestRated");
  }
  return marks;
}

/** Where the project stands, as an offer's word reads it: its status, and whether its customer cancelled it (0390). */
export interface ProjectStanding {
  status: string;
  cancelled: boolean;
}

/** «عروضي»'s words (my_offer.dart's OfferFilter), which the customer's offer card says too. */
export const OFFER_WORD = {
  accepted: "مقبول - جارٍ",
  done: "مقبول - مكتمل",
  cancelled: "ملغي",
  notPicked: "لم يُختر",
  notAccepted: "مرفوض",
} as const;

/**
 * The word on an offer's own card, to the customer (the app's offerStandingWord): the hired offer by its project's state,
 * another «لم يُختر» when the hire turned it out, «مرفوض» when refused on its own, «سحب المقاول عرضه» once withdrawn; null
 * while it waits.
 */
export function offerStandingWord(a: ProjectOffer, project: ProjectStanding): string | null {
  if (a.status === "approved") {
    if (project.cancelled) return OFFER_WORD.cancelled;
    if (project.status === "completed") return OFFER_WORD.done;
    if (project.status === "inProgress") return OFFER_WORD.accepted;
    return "مقبول";
  }
  if (notPicked(a)) return OFFER_WORD.notPicked;
  if (a.status === "rejected") return OFFER_WORD.notAccepted;
  if (a.status === "withdrawn") return "سحب المقاول عرضه";
  return null;
}

/** «4.9 (20)», or «جديد» with no rating, never 0.0 (the app's OfferStars), and the sentence a screen reader says. */
export function offerStars(a: ProjectOffer): { label: string; spoken: string; rated: boolean } {
  if (!contractorRated(a)) return { label: "جديد", spoken: "جديد، لا تقييم بعد", rated: false };
  const n = Math.min(5, Math.max(1, a.contractorRating as number)).toFixed(1);
  return {
    label: `${n} (${a.contractorRatingCount})`,
    spoken: `التقييم العام ${n} من 5، ${arabicCount(a.contractorRatingCount, RATING_COUNT_FORMS)}`,
    rated: true,
  };
}

/** reputation_badge.dart's kRatingCountForms. */
export const RATING_COUNT_FORMS = { one: "تقييم واحد", two: "تقييمان", few: "تقييمات", many: "تقييمًا" } as const;

/** project_card.dart's offersCountLabel: «عرض واحد», «عرضان», «3 عروض», «11 عرضًا». */
export const OFFER_COUNT_FORMS = { one: "عرض واحد", two: "عرضان", few: "عروض", many: "عرضًا" } as const;
export const offersCountLabel = (n: number): string => arabicCount(n, OFFER_COUNT_FORMS);

/** plan_widgets.dart's formatRiyals: the amount rounded, grouped by commas, then «ريال». */
export const formatRiyals = (n: number): string => `${Math.round(n).toLocaleString("en-US")} ريال`;

/** The customer's budget, as BudgetVerdict reads it: 0 for a bound not stated. */
export interface Budget {
  budgetMin: number;
  budgetMax: number;
}

/**
 * The budget's verdict on a price (the app's BudgetVerdict), on the customer's own pages only: nothing without both a
 * budget and a price; «ضمن الميزانية» inside it; over a ceiling by how much; else under the floor.
 */
export function budgetVerdict(b: Budget, a: Pick<Application, "price">): { label: string; tone: "within" | "over" | "under" } | null {
  const has = b.budgetMin > 0 || b.budgetMax > 0;
  if (!has || !(a.price > 0)) return null;
  const within = !(b.budgetMin > 0 && a.price < b.budgetMin) && !(b.budgetMax > 0 && a.price > b.budgetMax);
  if (within) return { label: "ضمن الميزانية", tone: "within" };
  if (b.budgetMax > 0 && a.price > b.budgetMax) {
    return { label: `أعلى من الميزانية بـ ${formatRiyals(a.price - b.budgetMax)}`, tone: "over" };
  }
  return { label: "أقل من الميزانية المحددة", tone: "under" };
}

/** Whether «قبول» is drawn beside the price: nobody hired yet, and the offer live (the app's `canAccept`). */
export const canAccept = (a: ProjectOffer, hired: boolean): boolean => !hired && offerLive(a);

/** Whether «رفض» is drawn: the project open, nobody hired, this offer still undecided, and addressed (`_canReject`). */
export const canReject = (a: ProjectOffer, projectOpen: boolean, hired: boolean): boolean =>
  projectOpen && !hired && a.status === "pending" && (a.apiId ?? "") !== "";

/** Whether a visit may still be arranged on this offer: live, and the project's work not ended (the app's
 *  `final bool visits = actionable && !_visitsOver(application);`). In play, the card draws SiteVisitCard; with none yet,
 *  the «معاينة» door. */
export const visitsOpen = (a: ProjectOffer, project: string): boolean => offerLive(a) && !visitsOver(a, project);

/** The confirmation «قبول» asks (the app's `_approve`): the price named, the chat promised where one opens, the rivals'
 *  fate said where any are left. */
export function acceptConfirm(a: ProjectOffer, o: { rivals: boolean; opensChat: boolean; today?: string }): string {
  const moves = hireMovesDatesLine(a, o.today ?? riyadhToday());
  return [
    hireConfirmLine(a, o.opensChat),
    ...(moves !== "" ? [moves] : []),
    ...(o.rivals ? ["سيتم الاعتذار عن بقية العروض، وسيتوقف الطلب عن استقبال عروض جديدة."] : []),
    "هل تريد المتابعة؟",
  ].join(" ");
}

/** The hire's confirmation, its first sentence (the app's `hireConfirmLine`, a86f48bd7): whose offer, at what price, and
 *  the chat it opens. Where that chat opens and the offer has milestones, they join it too: the hire writes them into it
 *  as the card «مراحل المشروع من العرض المقبول» (0503), so the customer agrees to that knowingly as well. */
export function hireConfirmLine(a: Pick<Application, "contractorName" | "price" | "proposedStages">, opensChat: boolean): string {
  const stages = opensChat && a.proposedStages.length > 0 ? "، وتُضاف مراحله إلى المحادثة" : "";
  return a.price > 0
    ? `سيتم قبول عرض ${a.contractorName} بمبلغ ${formatRiyals(a.price)}${opensChat ? "، وفتح محادثة بينكما" : ""}${stages}.`
    : `سيتم قبول عرض ${a.contractorName}${opensChat ? " وفتح محادثة بينكما" : ""}${stages}.`;
}

/** The hire's confirmation, its second sentence, where the offer's start has passed (the app's `hireMovesDatesLine`,
 *  df21c3a70; the owner, 22 Nov 2026: «1-yes do it»): the hire moves its period and every milestone forward together, to
 *  start on the hire's day (0503's `offer_shift_days`: the hire's day in Riyadh minus the offer's start, when above zero;
 *  an offer with no period moves nothing). '' where nothing moves: no period, or a start on `today` or after it. */
export const hireMovesDatesLine = (a: Pick<Application, "startsOn" | "endsOn">, today: string): string =>
  hasPeriod(a) && a.startsOn < today ? "موعد البدء في هذا العرض قد مضى، لذا ستُنقل مواعيده كلها لتبدأ من اليوم." : "";

/** Whether the customer's project has somebody hired on it: at work, finished, or cancelled after the hire. */
export const projectHasHire = (p: ProjectStanding): boolean =>
  p.status === "inProgress" || p.status === "completed" || p.cancelled;

/** The two pages' words (project_offers_page.dart, accepted_offer_page.dart, accepted_offer_band.dart). */
export const OFFERS_PAGE = {
  /** The project page's door, and the offers page's link back to it from «العرض المقبول». */
  allOffersButton: "عرض كل العروض على هذا المشروع",
  title: "العروض على هذا المشروع",
  /** The project page's door once somebody is hired, and that page's title. */
  acceptedButton: "العرض المقبول",
  acceptedHint: "ابدأ مراسلة المقاول لترتيب بدء العمل",
  acceptedDoneHint: "اكتمل المشروع، ويمكنك مراسلة المقاول متى احتجت",
  acceptedCancelledHint: "ألغيت هذا المشروع بعد قبول العرض",
  acceptedMessage: "مراسلة المقاول",
  noAccepted: "لا يوجد عرض مقبول على هذا المشروع الآن",
  none: "لا توجد عروض بعد",
  noneNoTrades: "أضف تخصصات لطلبك ليصل للمقاولين المناسبين، أو تصفح المقاولين وادعُ من يناسبك للتقديم.",
  noneWithTrades: "تصفح المقاولين في تخصصك وادعُ من يناسبك لتقديم عرض.",
  older: "عروض أقدم",
  olderFailed: "تعذر تحميل المزيد من العروض",
  sortTooltip: "ترتيب العروض",
  sortPrefix: "ترتيب: ",
} as const;

/** The hint under the accepted offer's state, by the project's state. */
export const acceptedHint = (p: ProjectStanding): string =>
  p.cancelled ? OFFERS_PAGE.acceptedCancelledHint : p.status === "completed" ? OFFERS_PAGE.acceptedDoneHint : OFFERS_PAGE.acceptedHint;

/** The offer card's own words (quote_widgets.dart's CommissionNote, applications_section.dart's `_approve`); the terms,
 *  the price lines, the milestones and the warranty are QuoteLine's, in myOffers.ts (one QuoteLine in the app). */
export const OFFER_CARD = {
  noPrice: "السعر بعد المعاينة",
  commission: (amount: number) => `عمولة مقاولون ١٪ على هذا الاتفاق: ${formatRiyals(amount)}`,
  acceptTitle: "قبول المقاول",
  /** What «قبول» says once the hire has landed, as the app's toast says it. */
  acceptDone: "تم قبول العرض",
  alreadyHired: "سبق أن قبلت عرضًا على هذا الطلب",
  /** The answers of the hire's two questions (applications_section.dart's `_approve`): the one asked first while the
   *  customer's own price waits («إلغاء» / «متابعة»), then «قبول المقاول» («إلغاء» / «قبول»). */
  cancel: "إلغاء",
  goOn: "متابعة",
} as const;

/** The footer's price door (applications_section.dart at 74970d0a, 0489): «سعر مقابل», a price of the customer's own,
 *  only while nobody's price waits — before any, or after a refusal (`_isOwner && canCounterAs(customer) &&
 *  awaitingRoundFrom == null`, priceTalkMove's "newPrice"). A contractor's price that waits on the customer is answered
 *  on the card instead, «سعر آخر» among its three answers; null wherever the customer has no price of their own to name. */
export const counterDoor = (o: Application): string | null =>
  priceTalkMove(o, "customer") === "newPrice" ? OFFER_DOOR.counter : null;

/** The icons that end an offer (design C), each its word. */
export const OFFER_DOOR = {
  profile: "الملف",
  message: "مراسلة",
  counter: "سعر مقابل",
  visit: "معاينة",
  reject: "رفض",
  accept: "قبول",
} as const;
