// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عروضي» in the app's words and by the app's rules, as its current build draws the page:
//   - mobile-app/lib/data/models/my_offer.dart — the nine chips (OfferFilter: wire, label, hint, emptyLine), the four
//     orders (OfferSort), the counts (OfferCounts), an offer's chip and the nearest one its own status says (standing,
//     fromStatus), the row's title;
//   - ui/pages/my_offers_page.dart — the card: its pill and its colours, its edge, «مراسلة العميل» on work won, the empty
//     state and the list's end;
//   - ui/widgets/quotes/offer_updates.dart — what the customer did and whose move it is (offerUpdatesFor), word for word;
//   - ui/widgets/quotes/quote_widgets.dart — the offer line (QuoteLine, a contractor's own: no marks, no tax, no validity);
//   - ui/widgets/quotes/site_visit_card.dart — a visit's moment (formatVisitMoment).
// Pure: no React, no database. The page shapes rows with it (src/lib/data/myOffers.ts); the chips read its words.
import { arabicCount } from "@/lib/arabicCount";
import { awaitingRoundFrom, hasPeriod, hasPrice, latestRound, priceMovedSinceSent, type Application, type ApplicationStatus } from "./application";
import { quoteDaysLabel, quotePeriodWithDays } from "./quoteTerms";
import { formatRiyals } from "./priceTalk";
import { isApiId } from "./moderationApi";

/** «عروضي»'s chips, by the server's names (D19 `filter`, `chip` and `counts`). `all` holds every offer. */
export type OfferFilter =
  | "all"
  | "open"
  | "accepted"
  | "done"
  | "notPicked"
  | "notAccepted"
  | "withdrawn"
  | "cancelled"
  | "closed";

/** The eight chips after «الكل», which partition the offers: an offer is under exactly one of them. */
export type OfferChip = Exclude<OfferFilter, "all">;

/** A chip: its wire name, its word (and the word on each offer's card under it), what it holds, and what it says empty. */
export interface OfferFilterWords {
  wire: OfferFilter;
  label: string;
  hint: string;
  emptyLine: string;
}

/**
 * The nine chips in the app's order and words (the owner, 16 Nov 2026: «add a lof of filters …»; their names and the
 * seventh state, 17 Nov: «go on and do your picks»; «لم يُختر» the same day: «refused or better status (not picked)»).
 * Each empty line is its own sentence: the singular words on the chips do not follow «عروض».
 */
export const OFFER_FILTERS: readonly OfferFilterWords[] = [
  { wire: "all", label: "الكل", hint: "كل عروضك على المشاريع", emptyLine: "لم تقدم أي عرض حتى الآن" },
  { wire: "open", label: "نشط", hint: "أرسلت عرضك ولم يختر العميل أحدًا بعد", emptyLine: "لا توجد عروض نشطة" },
  { wire: "accepted", label: "مقبول - جارٍ", hint: "قبل العميل عرضك والعمل جارٍ", emptyLine: "لا توجد عروض مقبولة قيد التنفيذ" },
  { wire: "done", label: "مقبول - مكتمل", hint: "قبل العميل عرضك واكتمل المشروع", emptyLine: "لا توجد عروض مكتملة بعد" },
  { wire: "notPicked", label: "لم يُختر", hint: "اختار العميل عرضًا آخر", emptyLine: "لا توجد عروض لم يخترها العميل" },
  { wire: "notAccepted", label: "مرفوض", hint: "رفض العميل عرضك", emptyLine: "لا توجد عروض مرفوضة" },
  { wire: "withdrawn", label: "مسحوب", hint: "سحبت عرضك", emptyLine: "لا توجد عروض مسحوبة" },
  { wire: "cancelled", label: "ملغي", hint: "قُبل عرضك ثم ألغى العميل المشروع", emptyLine: "لا توجد عروض ملغاة" },
  { wire: "closed", label: "مغلق", hint: "أُغلق المشروع قبل أن يختار العميل أحدًا، أو لم يعد متاحًا", emptyLine: "لا توجد عروض مغلقة" },
];

/** A chip's words. */
export function filterWords(filter: OfferFilter): OfferFilterWords {
  return OFFER_FILTERS.find((f) => f.wire === filter) ?? OFFER_FILTERS[0];
}

/** The chip the server named, or null for a name this build does not know (OfferFilter.fromWire). */
export function offerFilterFromWire(value: unknown): OfferFilter | null {
  return OFFER_FILTERS.find((f) => f.wire === value)?.wire ?? null;
}

/** The chip a URL asks for: one this build knows, else «الكل» — an older build's `active` and a hand-typed word included. */
export const offerFilterFrom = (value: unknown): OfferFilter => offerFilterFromWire(value) ?? "all";

/** The chip an offer is under, as the server named it (D19 `chip`): one of the eight, or null for anything else — `all`
 *  included, which holds every offer and is nobody's own (OfferFilter.chipFromWire). */
export function chipFromWire(value: unknown): OfferChip | null {
  const f = offerFilterFromWire(value);
  return f === null || f === "all" ? null : f;
}

/** The nearest chip the offer's own status says, for a row with no `chip`: its project's state is unknown, so a waiting
 *  offer reads «نشط» and an accepted one «مقبول - جارٍ»; a rejected one «لم يُختر» when a hire of another turned it out
 *  (`lostToHire`), «مرفوض» when it was refused on its own (OfferFilter.fromStatus). */
export function chipFromStatus(offer: { status: ApplicationStatus; lostToHire: boolean }): OfferChip {
  if (offer.status === "approved") return "accepted";
  if (offer.status === "rejected" && offer.lostToHire) return "notPicked";
  if (offer.status === "rejected") return "notAccepted";
  if (offer.status === "withdrawn") return "withdrawn";
  return "open";
}

/** The chip the offer is drawn under: the server's, or, from a store that sends none, its own status's (MyOffer.standing). */
export function standingOf(offer: { chip: unknown; status: ApplicationStatus; lostToHire: boolean }): OfferChip {
  return chipFromWire(offer.chip) ?? chipFromStatus(offer);
}

/** Whether an offer under `standing` is under `filter` (OfferFilter.matches): «الكل» keeps every one. */
export const matchesFilter = (filter: OfferFilter, standing: OfferChip): boolean => filter === "all" || standing === filter;

/** «عروضي»'s orders (the owner, 16 Nov 2026: «add sorting too and the default should be the latest»), D19 `sort`'s names. */
export type OfferSort = "latest" | "oldest" | "priceHigh" | "priceLow";

export const OFFER_SORTS: readonly { wire: OfferSort; label: string }[] = [
  { wire: "latest", label: "الأحدث" },
  { wire: "oldest", label: "الأقدم" },
  { wire: "priceHigh", label: "الأعلى سعرًا" },
  { wire: "priceLow", label: "الأقل سعرًا" },
];

/** The order a URL asks for: one of the four, else «الأحدث», the default. */
export const offerSortFrom = (value: unknown): OfferSort => OFFER_SORTS.find((s) => s.wire === value)?.wire ?? "latest";

export const sortLabel = (sort: OfferSort): string => OFFER_SORTS.find((s) => s.wire === sort)?.label ?? OFFER_SORTS[0].label;

/** The order menu's tooltip. */
export const OFFER_SORT_TOOLTIP = "ترتيب العروض";

/** How many offers each chip holds (D19's first page `counts`): every offer of the visitor's, never a page's. */
export type OfferCounts = Partial<Record<OfferFilter, number>>;

/** The server's counts, each chip by its name, or null when it sent none (a later page) — OfferCounts.fromJson. A name
 *  this build does not know (an older build's `active`) is read nowhere. */
export function offerCountsFrom(json: unknown): OfferCounts | null {
  if (typeof json !== "object" || json === null || Array.isArray(json)) return null;
  const by: OfferCounts = {};
  for (const { wire } of OFFER_FILTERS) {
    const n = (json as Record<string, unknown>)[wire];
    if (typeof n === "number" && Number.isFinite(n)) by[wire] = Math.trunc(n);
  }
  return by;
}

/** «عروضي»'s address for a chip, an order and a page: «الكل» and «الأحدث», the defaults, asked by asking nothing, as the
 *  app asks D19. */
/** «عروضي»'s chip and order for the rest of the browser's session — the app's UsersCubit keeps `myOffersFilter` and
 *  `myOffersSort` while the app runs, and «عروضي» opens again on them from the menu or the quote page
 *  (my_offers_page.dart's initState). A session cookie (no expiry: gone with the browser's session), written by the board
 *  as the contractor asks for a chip or an order, read by the page when its address names neither. */
export const MY_OFFERS_VIEW_COOKIE = "mk_my_offers_view";

/** The cookie's value: «accepted.oldest». */
export const myOffersViewValue = (filter: OfferFilter, sort: OfferSort): string => `${filter}.${sort}`;

/** The chip and the order the cookie keeps, when it names a chip and an order this build knows; null for anything else. */
export function myOffersViewFrom(value: string | null | undefined): { filter: OfferFilter; sort: OfferSort } | null {
  const parts = (value ?? "").split(".");
  if (parts.length !== 2) return null;
  const filter = offerFilterFromWire(parts[0]);
  const sort = OFFER_SORTS.find((s) => s.wire === parts[1])?.wire ?? null;
  return filter === null || sort === null ? null : { filter, sort };
}

/** What «عروضي» opens on: the address's own chip and order when it names either, else the session's (null when none). */
export function myOffersAsked(
  params: { chip?: unknown; sort?: unknown; cursor?: unknown }, kept: string | null | undefined,
): { filter: OfferFilter; sort: OfferSort } {
  const named = params.chip !== undefined || params.sort !== undefined || params.cursor !== undefined;
  const session = named ? null : myOffersViewFrom(kept);
  return session ?? { filter: offerFilterFrom(params.chip), sort: offerSortFrom(params.sort) };
}

export function myOffersHref(filter: OfferFilter, sort: OfferSort, cursor: string | null = null): string {
  const q = new URLSearchParams();
  if (filter !== "all") q.set("chip", filter);
  if (sort !== "latest") q.set("sort", sort);
  if (cursor) q.set("cursor", cursor);
  const s = q.toString();
  return s ? `/me/offers?${s}` : "/me/offers";
}

/** The page's own words (my_offers_page.dart): its title, the empty state's line under the chip's, and the list's foot
 *  (ListEndFooter's «عرض المزيد», true under every order, and its end). */
export const MY_OFFERS_TITLE = "عروضي";
export const MY_OFFERS_EMPTY_CAPTION = "تصفح المشاريع المعروضة وقدّم عرض سعر، وستجد كل عروضك هنا.";
export const MY_OFFERS_MORE = "عرض المزيد";
export const MY_OFFERS_END = "لا توجد عروض أخرى";
/** The foot's words when the next page did not come (my_offers_page.dart's ListEndFooter `error`). */
export const MY_OFFERS_MORE_FAILED = "تعذر تحميل المزيد من العروض";
/** The foot's control once a page did not come: ListEndFooter's own «إعادة المحاولة» (list_footer.dart), which
 *  my_offers_page.dart draws by handing it `onRetry`. */
export const MY_OFFERS_RETRY = "إعادة المحاولة";

/** How many offers one read of «عروضي» asks for, the first page and each one added under it: the app's
 *  `QuotesApi.pageSize` (quotes_api.dart), the page the app's list grows by as it is scrolled. */
export const MY_OFFERS_PAGE = 15;

/** my_offers_page.dart's `_open`: an offer whose project is no longer shown (the customer deleted it, or it left the
 *  board) is said so in the app's alert toast, and the contractor stays on «عروضي» — «an ordinary outcome», never a
 *  failure. */
export const MY_OFFERS_PROJECT_GONE = "لم يعد هذا المشروع متاحا";

/** «عرضي على هذا المشروع» on a project no longer shown sends the visitor back to «عروضي» to be told so, once: an address
 *  that names no chip, order or page, so «عروضي» opens on the session's (myOffersAsked). */
export const MY_OFFERS_GONE_PARAM = "gone";
export const MY_OFFERS_GONE_HREF = `/me/offers?${MY_OFFERS_GONE_PARAM}=1`;

/** Riyadh is UTC+3 all year: the Kingdom keeps no daylight saving (riyadh_time.dart). */
const RIYADH_MS = 3 * 60 * 60 * 1000;

/** A stamp that names its zone — `Z` or an offset — is an instant, which the API sends in UTC. */
const INSTANT = /(Z|[+-]\d{2}:?\d{2})$/;

/** The DAY of a server instant in Riyadh, `YYYY-MM-DD`; a value that is not an instant is cut as it is (riyadhDay). */
export function riyadhDay(raw: string): string {
  const s = raw.trim();
  let wall = s;
  if (INSTANT.test(s)) {
    const at = Date.parse(s);
    if (!Number.isNaN(at)) wall = new Date(at + RIYADH_MS).toISOString();
  }
  return wall.length >= 10 ? wall.slice(0, 10) : wall;
}

/** What to title the row (MyOffer.title): the project's excerpt, or a plain label for an offer with none — a project D19
 *  no longer lists, or an offer from before the excerpt — by the date the offer was filed. */
export function offerTitle(projectSummary: string, filedAt: string): string {
  const summary = projectSummary.trim();
  return summary !== "" ? summary : `مشروع بتاريخ ${riyadhDay(filedAt)}`;
}

/** The pill's colour (my_offers_page.dart's _statusPill): work won in the accent, a waiting offer in amber, one nobody
 *  will decide any more in grey. */
export type PillTone = "accent" | "amber" | "muted";

export function pillTone(standing: OfferChip): PillTone {
  switch (standing) {
    case "accepted":
    case "done":
      return "accent";
    case "open":
      return "amber";
    default:
      return "muted";
  }
}

/** Work won and standing: «مقبول - جارٍ» and «مقبول - مكتمل». An accepted offer whose project was cancelled («ملغي»), or
 *  is out of sight now («مغلق»), is not drawn as won (17 Nov 2026). */
export const isWorkWon = (standing: OfferChip): boolean => standing === "accepted" || standing === "done";

/** Whether the card draws «مراسلة العميل»: on work won, on a project the API names — its conversation is found by the
 *  hire (my_offers_page.dart's _messagesCustomer; ChatApi.canOpen by hire). */
export const messagesCustomer = (standing: OfferChip, requestId: string): boolean => isWorkWon(standing) && isApiId(requestId);

// ---- what the customer did, and whose move it is (offer_updates.dart) ------------------------------------------------

/** How an update reads: `owed` is the contractor's move (amber, and the card's edge with it), `good` something agreed,
 *  `plain` news that asks nothing of them. */
export type OfferUpdateTone = "owed" | "good" | "plain";

/** The icon an update is drawn with: the app's Icons.price_change_outlined, handshake_outlined, do_not_disturb_on_outlined,
 *  event_outlined, event_available_outlined and event_busy_outlined. */
export type OfferUpdateIcon = "priceChange" | "handshake" | "declined" | "event" | "eventAvailable" | "eventBusy";

/** One thing that happened on a contractor's offer, as «عروضي»'s card says it (the owner, 18 Nov 2026, first-hand: «if
 *  the user did anything like modify offer price or the offer set a time for the contractor to come you have to display
 *  this in the outer offer card of the contractor not in the details page only»). */
export interface OfferUpdate {
  /** `negotiation` or `visit`: which of the two the line is about. */
  what: "negotiation" | "visit";
  icon: OfferUpdateIcon;
  title: string;
  /** The number or the moment, or '' where the title says it all. */
  detail: string;
  /** «بانتظار ردك» and the like: whose move it is, or '' when nobody owes one. */
  tag: string;
  tone: OfferUpdateTone;
}

/** What the card says happened on `a`, the contractor's own offer: the latest move in the price talk while the offer is
 *  still undecided (a decided one says so in its pill, and its price is already the agreed one), and the site visit in
 *  the state it is in. Whose move it is comes first. Nothing when nothing happened. */
export function offerUpdatesFor(a: Application): OfferUpdate[] {
  const out = [negotiationUpdate(a), visitUpdate(a)].filter((u): u is OfferUpdate => u !== null);
  return out.sort((x, y) => (x.tone === "owed" ? 0 : 1) - (y.tone === "owed" ? 0 : 1));
}

/** The latest round, from the contractor's side. Whose answer it waits on is the API build's (the app's one build): a
 *  pending offer's only. */
function negotiationUpdate(a: Application): OfferUpdate | null {
  const last = latestRound(a);
  if (last === null || a.status !== "pending") return null;
  const customer = last.by === "customer";
  switch (last.kind) {
    case "counter": {
      const title =
        last.price > 0
          ? customer ? "العميل اقترح سعرًا جديدًا" : "اقترحت سعرًا جديدًا"
          : last.durationDays > 0
            ? customer ? "العميل اقترح مدة جديدة" : "اقترحت مدة جديدة"
            : customer ? "ردّ العميل على عرضك" : "أرسلت ردك للعميل";
      const parts: string[] = [];
      if (last.price > 0) {
        // Against what the contractor asks now: the customer's number beside the one it would replace.
        parts.push(customer && hasPrice(a) && a.price !== last.price
          ? `${formatRiyals(last.price)} بدل ${formatRiyals(a.price)}`
          : formatRiyals(last.price));
      }
      // Only a round filed before the period (0501) carries days: a round is about the price (plan §6). In the words the
      // offer card says its own days in («مدة التنفيذ 20 يومًا», ff3b3cf67).
      if (last.durationDays > 0) parts.push(quoteDuration(last.durationDays));
      const owed = awaitingRoundFrom(a, "api");
      return {
        what: "negotiation",
        icon: "priceChange",
        title,
        detail: parts.join(" · "),
        tag: owed === "contractor" ? "بانتظار ردك" : owed === "customer" ? "بانتظار رد العميل" : "",
        tone: owed === "contractor" ? "owed" : "plain",
      };
    }
    case "accepted": {
      const agreed = last.price > 0 ? last.price : a.price;
      return {
        what: "negotiation",
        icon: "handshake",
        title: customer ? "وافق العميل على السعر المقترح" : "وافقت على سعر العميل",
        detail: agreed > 0 ? formatRiyals(agreed) : "",
        tag: "",
        tone: "good",
      };
    }
    case "declined":
      return {
        what: "negotiation",
        icon: "declined",
        title: customer ? "لم يوافق العميل على السعر المقترح" : "اعتذرت عن سعر العميل",
        detail: "",
        tag: "",
        tone: "plain",
      };
  }
}

/** The site visit, from the contractor's side: who asked for it, and whose answer it waits on. Who proposed it is the
 *  server's answer relative to the reader (`visitProposedByMe`): true the contractor, false the customer, absent not said. */
function visitUpdate(a: Application): OfferUpdate | null {
  const at = visitWallClock(a.visitAt);
  if (a.visitStatus === "none" || at === null) return null;
  const mine = a.visitProposedByMe ?? null;
  const moment = formatVisitMoment(at);
  // An offer that is out of the running owes nobody an answer about a visit.
  const live = a.status === "pending" || a.status === "approved";
  switch (a.visitStatus) {
    case "proposed": {
      const owed = live && mine === false;
      return {
        what: "visit",
        icon: "event",
        title: mine === false ? "العميل طلب معاينة للموقع" : mine === true ? "اقترحت موعد معاينة" : "موعد معاينة مقترح",
        detail: moment,
        tag: !live ? "" : owed ? "بانتظار ردك" : mine === true ? "بانتظار تأكيد العميل" : "بانتظار التأكيد",
        tone: owed ? "owed" : "plain",
      };
    }
    case "confirmed":
      return { what: "visit", icon: "eventAvailable", title: "معاينة مؤكدة", detail: moment, tag: "", tone: "good" };
    case "declined":
      // The one who answered is the one who did not propose.
      return {
        what: "visit",
        icon: "eventBusy",
        title: mine === true ? "اعتذر العميل عن موعد المعاينة" : mine === false ? "اعتذرت عن موعد المعاينة" : "تم الاعتذار عن الموعد",
        detail: moment,
        tag: "",
        tone: "plain",
      };
  }
}

/** A zone-less stamp, read as the wall clock it is written in (the app reads one as the phone's own time). */
const WALL = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/;

/**
 * A visit's moment on Riyadh's wall clock, as a Date whose UTC fields ARE that wall clock; null when there is none or it
 * will not parse (ServiceApplication.visitDateTime). An instant — the API's, in UTC — is moved to Riyadh, so a browser in
 * another zone names the hour the phone in the Kingdom names; a stamp with no zone is read as written.
 */
export function visitWallClock(raw: string): Date | null {
  const s = raw.trim();
  if (s === "") return null;
  if (INSTANT.test(s)) {
    const at = Date.parse(s);
    return Number.isNaN(at) ? null : new Date(at + RIYADH_MS);
  }
  const m = WALL.exec(s);
  if (!m) return null;
  const [, y, mo, d, h = "0", mi = "0", sec = "0"] = m;
  const at = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(sec));
  return Number.isNaN(at) ? null : new Date(at);
}

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
/** By `getUTCDay`: Sunday first (the Dart's list is by `DateTime.weekday`, Monday first). */
const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** «الأحد 25 مايو، 4:30 م» (site_visit_card.dart's formatVisitMoment), from a wall clock `visitWallClock` made. */
export function formatVisitMoment(wall: Date): string {
  const hour = wall.getUTCHours();
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const minute = String(wall.getUTCMinutes()).padStart(2, "0");
  const period = hour < 12 ? "ص" : "م";
  return `${WEEKDAYS[wall.getUTCDay()]} ${wall.getUTCDate()} ${MONTHS[wall.getUTCMonth()]}، ${hour12}:${minute} ${period}`;
}

/** The card's edge (my_offers_page.dart's _OfferCard): a move owed by the contractor draws it amber, over the won one —
 *  it is the thing to do next; work won in the accent; anything else the plain hairline. */
export type CardEdge = "owed" | "won" | "plain";

export function cardEdge(standing: OfferChip, updates: readonly OfferUpdate[]): CardEdge {
  if (updates.some((u) => u.tone === "owed")) return "owed";
  return isWorkWon(standing) ? "won" : "plain";
}

// ---- the offer line (quote_widgets.dart's QuoteLine: «عروضي»'s card and the customer's offer card) ------------------------

/** Never «0 ريال»: an offer without a price is a contractor asking to see the site, not a free one. */
export const QUOTE_NO_PRICE = "السعر بعد المعاينة";
/** An older offer's days, «مدة التنفيذ 45 يومًا» (counted words since ff3b3cf67). */
export const quoteDuration = (days: number): string => `مدة التنفيذ ${quoteDaysLabel(days)}`;

/** When the work runs, in short (plan §4, the card's one term chip): the period, «من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا», or
 *  for an offer filed before the period (0501) its days; null for neither. No materials chip: the sheet no longer asks who
 *  supplies them (plan §1.5). The app's `_terms`. */
export function offerTermChip(a: Pick<Application, "startsOn" | "endsOn" | "durationDays">, today: string): string | null {
  if (hasPeriod(a)) return quotePeriodWithDays(a, today);
  return a.durationDays > 0 ? quoteDuration(a.durationDays) : null;
}

/** «تفصيل السعر», or, once a price talk moved the price, «تفصيل السعر كما أُرسل: X ريال»: the lines explain the price as
 *  sent and a round never re-splits them (plan §6). */
export const priceLinesTitle = (a: Pick<Application, "filedPrice" | "price">): string =>
  priceMovedSinceSent(a) ? `تفصيل السعر كما أُرسل: ${formatRiyals(a.filedPrice)}` : "تفصيل السعر";
/** The tag beside the title where the price is the lines' sum. */
export const PARTS_TAG = "سعر بالبنود";
export const breakdownMismatch = (total: number): string => `مجموع البنود ${formatRiyals(total)} ويختلف عن المبلغ المعلن`;
/** «عرض على مرحلة واحدة», «عرض على مرحلتين», «عرض على 3 مراحل», «عرض على 11 مرحلة». */
export const stagesHeading = (count: number): string =>
  `عرض على ${arabicCount(count, { one: "مرحلة واحدة", two: "مرحلتين", few: "مراحل", many: "مرحلة" })}`;
export const stagesMismatch = (total: number): string => `مجموع المراحل ${formatRiyals(total)} ويختلف عن المبلغ المعلن`;
/** «الضمان: …», last on the card (the owner, 21 Nov 2026: «3-yes»). */
export const warrantyLine = (warranty: string): string => `الضمان: ${warranty}`;
