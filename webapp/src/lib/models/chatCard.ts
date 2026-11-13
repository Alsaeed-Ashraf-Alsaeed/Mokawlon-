// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * ONE CONVERSATION'S CARD ON THE CHATS PAGE, as the app draws it (mobile-app/lib/ui/widgets/chat/chat_card.dart and
 * chat_about_model.dart; the owner, 13 Nov 2026, first-hand: «all these details should appear in the chats page in the cards»
 * ~17:42; «3-no photos neede the card is compact but has more detaisl» ~18:10; «good the compact looks good» ~18:13; the people
 * tab ~18:38). The approved compact card: the conversation first (who, their role and marks, when, the last message, unread),
 * then what it is about in one tight panel: a listing's kind, title and status, its facts and place, its price, the deal or
 * the hire between the two, and in «مغلقة» whether the chat goes on; or, on a chat about no listing, the person in one quiet
 * line (city, rating, trades), a sponsored ad's one line, or an old chat's label. NO PHOTOGRAPH of a listing: the avatar is
 * the person's own picture, as the app's is.
 *
 * Every word is the app's, from its code, and chatCard.test.ts holds them to the Dart; the catalogue words (a property's type
 * and offer, a good's category and condition, a project's type) come from the catalogues generated from the same Dart, and
 * the place and trade names from the catalogues the boards read. Nothing a card shows is read for it: core's J1 decorates
 * each row it sends (`about`, `person`). Never a phone or a licence number: neither is in what core sends.
 *
 * Pure: the page resolves the names, this builds what the card draws, `components/chat/ChatCard.tsx` draws it.
 */
import type { Thread } from "../../../../backend/core/src/chat.ts";
import { OFFER_GROUP_LABEL, offerInfo, typeSpec as propertyTypeSpec } from "@/lib/generated/propertySchema";
import { typeSpec as listingTypeSpec } from "@/lib/generated/listingSchema";
import { projectTypeSpec } from "@/lib/generated/projectSchema";
import { safeImageUrl } from "@/lib/safe";
import { priceLabel as propertyPriceLabel, priceUnitLabel as propertyPriceUnit } from "./property";
import { CONDITION_LABEL, type ListingCondition } from "./listing";
import { arabicRelativeTime } from "./time";
import type { ChatsKind } from "./chatTabs";

/** What a thread can be about (0436's `advert_kind`), the API's words. */
export type AdvertKind = "property" | "listing" | "sponsoredAd" | "request";
const ADVERT_KINDS: readonly AdvertKind[] = ["property", "listing", "sponsoredAd", "request"];

/** Where a listing stands (PLAN §6.3), by the API's word; '' for a word this build does not know, or none: no chip. */
export type AboutStatus =
  | "" | "live" | "reserved" | "closed" | "sold" | "paused" | "expired" | "review"
  | "open" | "inProgress" | "completed" | "cancelled" | "withdrawn" | "removed";

/** The words each kind's `status` takes (chat_about_model.dart's `_byKind`; core's ABOUT_STATUSES). A word of another
 *  kind's is not this kind's. */
export const ABOUT_STATUS_WORDS: Readonly<Record<AdvertKind, readonly AboutStatus[]>> = {
  property: ["live", "reserved", "closed", "paused", "expired", "review", "withdrawn", "removed"],
  listing: ["live", "reserved", "sold", "paused", "expired", "review", "withdrawn", "removed"],
  request: ["open", "inProgress", "completed", "closed", "cancelled", "withdrawn", "removed"],
  sponsoredAd: ["live", "paused", "expired", "review", "withdrawn", "removed"],
};

/** Gone from what anyone may read: the owner withdrew it, or it is hidden. Its card carries no price and no facts. */
const bare = (s: AboutStatus): boolean => s === "withdrawn" || s === "removed";

export type DealState = "proposed" | "confirmed" | "declined" | "withdrawn" | "voided";
const DEAL_STATES: readonly DealState[] = ["proposed", "confirmed", "declined", "withdrawn", "voided"];
export interface CardDeal { state: DealState; mine: boolean }

const QUOTE_WORDS = ["pending", "approved", "rejected", "withdrawn"] as const;
const HIRE_WORDS = ["hired", "done", "cancelled"] as const;

interface AboutBase { status: AboutStatus; title: string; mine: boolean }
/** What a chat is about, as its card reads it (chat_about_model.dart's ChatAbout and its four kinds). */
export type CardAbout =
  | (AboutBase & {
    kind: "property"; propertyType: string; offerType: string; offerGroup: string; price: number | null;
    area: number | null; bedrooms: number | null; bathrooms: number | null; cityId: number | null; districtId: number | null;
    deal: CardDeal | null;
  })
  | (AboutBase & {
    kind: "listing"; categoryKey: string; condition: string; price: number | null; priceText: string; priceUnit: string;
    cityId: number | null; districtId: number | null; deal: CardDeal | null;
  })
  | (AboutBase & {
    kind: "request"; projectTypeKey: string; budgetMin: number | null; budgetMax: number | null; isUrgent: boolean;
    applicationsCount: number; cityId: number | null; districtId: number | null; quote: string; hire: string;
  })
  | (AboutBase & { kind: "sponsoredAd"; cityId: number | null });

type Row = Record<string, unknown>;
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const int = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : null);
const oneOf = (v: unknown, words: readonly string[]): string => (typeof v === "string" && words.includes(v) ? v : "");

/**
 * The advert a thread is about, as the app reads it (ChatApi's thread): a kind this build knows AND an id, or none ('') —
 * the pair's general chat. Both or neither, as the server keeps them.
 */
export function advertKindOf(t: Pick<Thread, "advertKind" | "advertId">): AdvertKind | "" {
  const kind = t.advertKind as string | null;
  return kind !== null && (ADVERT_KINDS as readonly string[]).includes(kind) && (t.advertId ?? "") !== ""
    ? (kind as AdvertKind) : "";
}

/** The chip a conversation is listed under (chat_tab.dart's ChatTabKind.of): a property's, a good's and a project's under
 *  their own, and ANYTHING ELSE under «الأشخاص» — the pair's general chat, a sponsored ad's, a kind this build does not know. */
export function chipKindOf(advertKind: string): Exclude<ChatsKind, "all"> {
  return advertKind === "property" || advertKind === "listing" || advertKind === "request" ? advertKind : "people";
}

function dealOf(v: unknown): CardDeal | null {
  if (!v || typeof v !== "object") return null;
  const d = v as Row;
  return (DEAL_STATES as readonly unknown[]).includes(d.state) ? { state: d.state as DealState, mine: d.mine === true } : null;
}

/**
 * J1's `about` for a chat about `kind`, as the app's ChatAbout.fromWire reads it: null when there is none, and when it names
 * another kind than the chat's own (one fact, two records: the card then says less, never the wrong thing). A status this
 * build does not know is none.
 */
export function cardAboutOf(kind: AdvertKind | "", about: unknown): CardAbout | null {
  if (kind === "" || !about || typeof about !== "object") return null;
  const r = about as Row;
  if (r.kind !== kind) return null;
  const status = (ABOUT_STATUS_WORDS[kind] as readonly unknown[]).includes(r.status) ? (r.status as AboutStatus) : "";
  const base: AboutBase = { status, title: text(r.title).trim(), mine: r.mine === true };
  switch (kind) {
    case "property":
      return {
        ...base, kind, propertyType: text(r.propertyType), offerType: text(r.offerType), offerGroup: text(r.offerGroup),
        price: num(r.price), area: num(r.area), bedrooms: num(r.bedrooms), bathrooms: num(r.bathrooms),
        cityId: int(r.cityId), districtId: int(r.districtId), deal: dealOf(r.deal),
      };
    case "listing":
      return {
        ...base, kind, categoryKey: text(r.categoryKey), condition: text(r.condition), price: num(r.price),
        priceText: text(r.priceText).trim(), priceUnit: text(r.priceUnit), cityId: int(r.cityId), districtId: int(r.districtId),
        deal: dealOf(r.deal),
      };
    case "request":
      return {
        ...base, kind, projectTypeKey: text(r.projectTypeKey), budgetMin: num(r.budgetMin), budgetMax: num(r.budgetMax),
        isUrgent: r.isUrgent === true, applicationsCount: int(r.applicationsCount) ?? 0, cityId: int(r.cityId),
        districtId: int(r.districtId), quote: oneOf(r.quote, QUOTE_WORDS), hire: oneOf(r.hire, HIRE_WORDS),
      };
    case "sponsoredAd":
      return { ...base, kind, cityId: int(r.cityId) };
  }
}

/** The place a card names, as ids: its city and district, for the page to name from the place catalogue. */
export function placeIdsOf(about: CardAbout | null): { cityId: number | null; districtId: number | null } | null {
  if (!about) return null;
  const districtId = about.kind === "sponsoredAd" ? null : about.districtId;
  return about.cityId === null && districtId === null ? null : { cityId: about.cityId, districtId };
}

/** The other person of a people chat, as the app's ChatPerson reads J1's `person`. */
export interface CardPerson {
  contractor: boolean;
  city: string;
  verified: boolean;
  nafathVerified: boolean;
  /** The combined rating their profile shows; null with none. */
  rating: { avg: number; count: number } | null;
  /** A contractor's trade ids, in the server's order; none for a customer. */
  tradeIds: number[];
}

/** J1's `person`, or null. `kind` is a contractor only by that exact word. */
export function cardPersonOf(person: unknown): CardPerson | null {
  if (!person || typeof person !== "object") return null;
  const p = person as Row;
  const contractor = p.kind === "contractor";
  const rating = p.rating && typeof p.rating === "object" ? (p.rating as Row) : null;
  const avg = num(rating?.avg), count = num(rating?.count);
  const rated = avg !== null && count !== null && count > 0;
  const tradeIds = contractor && Array.isArray(p.trades)
    ? (p.trades as unknown[]).map((t) => (t && typeof t === "object" ? int((t as Row).tradeId) : null)).filter((n): n is number => n !== null)
    : [];
  return {
    contractor,
    city: typeof p.city === "string" ? p.city.trim() : "",
    verified: p.verified === true,
    nafathVerified: p.nafathVerified === true,
    rating: rated ? { avg: avg!, count: Math.trunc(count!) } : null,
    tradeIds,
  };
}

/** At most this many trades on a card (ChatPerson.maxTrades). */
export const MAX_TRADES = 3;

/** A person's trade names on the card: the catalogue's labels for their ids, in order, each once, at most three; an id the
 *  catalogue does not name is left out (ChatPerson.fromWire). */
export function cardTrades(labels: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of labels) {
    if (out.length >= MAX_TRADES) break;
    const label = raw.trim();
    if (label !== "" && !out.includes(label)) out.push(label);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------- words

/** The words the app's public profile names a person's kind with (public_profile_page.dart's kPublicContractor and
 *  kPublicCustomer), and the two marks (kPublicVerified, kPublicNafath): the site says the marks in words to a screen reader. */
export const PUBLIC_CONTRACTOR = "مقاول";
export const PUBLIC_CUSTOMER = "صاحب مشروع أو عقار";
export const PUBLIC_VERIFIED = "حساب موثق";
export const PUBLIC_NAFATH = "موثق عبر النفاذ الوطني";

/** The other party when the API names nobody, and when they deleted their account (ChatApi.someone, ChatApi.gone). */
export const SOMEONE = "أحد المستخدمين";
export const GONE = "حساب غير موجود";

/** A conversation nobody has written in yet. */
export const NO_MESSAGES = "لا توجد رسائل بعد";

/** «بخصوص العقار» and its kin: a line's lead for a conversation about one advert of `kind` (chat_about.dart's chatAboutLead). */
export const ABOUT_LEAD: Readonly<Record<AdvertKind, string>> = {
  property: "بخصوص العقار", listing: "بخصوص السلعة", sponsoredAd: "بخصوص الإعلان", request: "بخصوص المشروع",
};
/** The same where the conversation holds no title (chatAboutUntitled). */
export const ABOUT_UNTITLED: Readonly<Record<AdvertKind, string>> = {
  property: "بخصوص عقار", listing: "بخصوص سلعة", sponsoredAd: "بخصوص إعلان", request: "بخصوص مشروع",
};

/**
 * A chip's ink, the app's: the brand green; the amber of a wait (askedServiceStatusColor(pending)); the blue of work in hand
 * (…(inProgress)); the deal's green and red (deal_strip.dart's `_confirmedInk`, `_declinedInk`); the quiet greys
 * (textSecondary, textFaint). The component paints each on itself at a tenth, as the app's chip does.
 */
export type ChipTone = "accent" | "amber" | "blue" | "confirmed" | "declined" | "muted" | "faint";
export type ChipIcon = "lock" | "hourglass" | "taskAlt" | "highlightOff" | "verified" | "handshake" | "quote" | "forum";
export interface CardChip { label: string; tone: ChipTone; icon?: ChipIcon }

/** Who the other person is to the caller, in one word (chat_card.dart's chatRoleWord): on a property or a good, «المعلن» who
 *  published it, or «مهتم» who wrote about the caller's; on a project, «العميل» or «مقاول»; on a chat about no listing, the
 *  person's public kind. '' when the card cannot tell. */
export function roleWord(chip: Exclude<ChatsKind, "all">, about: CardAbout | null, person: CardPerson | null): string {
  if (chip === "people") return person === null ? "" : person.contractor ? PUBLIC_CONTRACTOR : PUBLIC_CUSTOMER;
  if (about === null) return "";
  if (about.kind === "request") return about.mine ? "مقاول" : "العميل";
  return about.mine ? "مهتم" : "المعلن";
}

/** A property's offer as the wire names it, only when the catalogue knows the word, and its group, from the offer when known,
 *  else from the stored group when that is one of the four. */
function offerTypeOf(a: { offerType: string }) {
  return a.offerType !== "" ? offerInfo(a.offerType) : undefined;
}
function offerGroupOf(a: { offerType: string; offerGroup: string }): "sale" | "rent" | "wanted" | "other" | null {
  const type = offerTypeOf(a);
  if (type) return type.group;
  return a.offerGroup === "sale" || a.offerGroup === "rent" || a.offerGroup === "wanted" || a.offerGroup === "other"
    ? a.offerGroup : null;
}

/** A closed property by how it was offered: the deal's own verb (deal_outcome.dart). */
function closedWord(about: CardAbout): string {
  const group = about.kind === "property" ? offerGroupOf(about) : null;
  return group === "sale" ? "تم البيع" : group === "rent" ? "تم التأجير" : "تمت الصفقة";
}

/** The status chip of a listing (chatStatusChip), or null: a status this build does not know draws none. The closed family
 *  carries a lock, in the deal's green to the pair it closed for and its red to everyone else. */
export function statusChip(about: CardAbout, closedAs = ""): CardChip | null {
  const settled: ChipTone = closedAs === "agreed" ? "confirmed" : "declined";
  switch (about.status) {
    case "":
      return null;
    case "live":
      return { label: "متاح", tone: "accent" };
    case "reserved":
      return { label: "محجوز", tone: "amber" };
    case "closed":
      if (about.kind === "request") return { label: "مغلق", tone: "declined", icon: "lock" };
      return { label: closedWord(about), tone: settled, icon: "lock" };
    case "sold":
      return { label: "تم البيع", tone: settled, icon: "lock" };
    case "paused":
      return { label: "موقوف مؤقتًا", tone: "muted" };
    case "expired":
      return { label: "انتهى العرض", tone: "muted" };
    case "review":
      return { label: "قيد المراجعة", tone: "amber" };
    case "open":
      return { label: "يستقبل العروض", tone: "accent" };
    case "inProgress":
      return { label: "قيد التنفيذ", tone: "blue" };
    case "completed":
      return { label: "مكتمل", tone: settled, icon: "lock" };
    case "cancelled":
      return { label: "ملغي", tone: "declined", icon: "lock" };
    case "withdrawn":
      return { label: "محذوف", tone: "declined", icon: "lock" };
    case "removed":
      return { label: "غير متاح", tone: "declined" };
  }
}

/** The app's propertyMetaLine over what a chat's `about` names (bedrooms, bathrooms, area): «3 غرف نوم · 2 دورات مياه · 120 م²»,
 *  each part only above zero; a whole area as a whole number. */
function propertyMetaLine(a: { bedrooms: number | null; bathrooms: number | null; area: number | null }): string {
  const parts: string[] = [];
  if ((a.bedrooms ?? 0) > 0) parts.push(`${a.bedrooms} غرف نوم`);
  if ((a.bathrooms ?? 0) > 0) parts.push(`${a.bathrooms} دورات مياه`);
  const area = a.area ?? 0;
  if (area > 0) parts.push(`${Number.isInteger(area) ? Math.trunc(area) : area} م²`);
  return parts.join(" · ");
}

/** The API's condition word to the catalogue's (listings_api.dart's `_conditionWord`): `isNew` is the model's `new`; an
 *  unstated or unknown one is none. */
function conditionLabel(apiWord: string): string {
  const model: ListingCondition = apiWord === "isNew" ? "new"
    : apiWord === "likeNew" || apiWord === "used" || apiWord === "refurbished" || apiWord === "scrap" ? apiWord : "";
  return CONDITION_LABEL[model];
}

/**
 * The facts and place line (chatFacts), in the board's words, each part dropped when it is not known: a property's type, offer,
 * rooms and area; a good's condition and category; a project's type, its quotes and «عاجل» while it is open; then the city and
 * the district. Nothing for a listing withdrawn or removed.
 */
export function cardFacts(about: CardAbout, place: { city: string; district: string }): string[] {
  if (bare(about.status)) return [];
  let parts: string[];
  switch (about.kind) {
    case "property": {
      const group = offerGroupOf(about);
      parts = [
        (about.propertyType ? propertyTypeSpec(about.propertyType)?.label : undefined) ?? "",
        offerTypeOf(about)?.label ?? (group ? OFFER_GROUP_LABEL[group] : undefined) ?? "",
        propertyMetaLine(about),
        place.city,
        place.district,
      ];
      break;
    }
    case "listing":
      parts = [conditionLabel(about.condition), listingTypeSpec(about.categoryKey)?.label ?? "", place.city, place.district];
      break;
    case "request":
      parts = [
        projectTypeSpec(about.projectTypeKey)?.label ?? "",
        ...(about.applicationsCount > 0 ? [`${about.applicationsCount} متقدم`] : []),
        ...(about.isUrgent && about.status === "open" ? ["عاجل"] : []),
        place.city,
        place.district,
      ];
      break;
    case "sponsoredAd":
      parts = [place.city];
      break;
  }
  return parts.map((p) => p.trim()).filter((p) => p !== "");
}

/** The app's formatAmount and formatRiyals (plan_widgets.dart): rounded, grouped by threes with commas; then «ريال». */
function formatAmount(n: number): string {
  const rounded = Math.round(Math.abs(n));
  const digits = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return n < 0 && rounded !== 0 ? `-${digits}` : digits;
}
const formatRiyals = (n: number): string => `${formatAmount(n)} ريال`;

/** A budget's ceiling as the app reads one (asked_service_model.dart's `_budget`). */
const MAX_BUDGET = 100_000_000;

/** A good's price as the app's Listing.priceLabel says it on this card: the seller's own words, else «السعر عند الطلب»
 *  for none, else the whole number (as the app writes it, ungrouped) and what it is per. */
function listingPrice(a: { price: number | null; priceText: string; priceUnit: string }): string {
  if (a.priceText.trim() !== "") return a.priceText.trim();
  const price = a.price ?? 0;
  if (price <= 0) return "السعر عند الطلب";
  const n = String(Math.trunc(price));
  switch (a.priceUnit) {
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
 * The price as the board says it (chatPrice): a property's number and what it is per, or «على السوم»; a good's own words, or
 * its number and unit, or «السعر عند الطلب»; a project's budget as a range («من … إلى … ريال»), a ceiling or a floor (the app's
 * BudgetChip.describe). '' for none (a sponsored ad's is not on its card), and for a listing withdrawn or removed.
 */
export function cardPrice(about: CardAbout): string {
  if (bare(about.status)) return "";
  switch (about.kind) {
    case "property": {
      const label = propertyPriceLabel({ price: about.price });
      if ((about.price ?? 0) <= 0) return label;
      return `${label} ${propertyPriceUnit({ offerType: offerTypeOf(about) ? about.offerType : null })}`;
    }
    case "listing":
      return listingPrice(about);
    case "request": {
      // The app's AskedService reads a budget as none at or below zero and at most 100,000,000 (asked_service_model.dart).
      const budget = (n: number | null): number => (n === null || n <= 0 ? 0 : Math.min(n, MAX_BUDGET));
      const min = budget(about.budgetMin), max = budget(about.budgetMax);
      if (min > 0 && max > 0) return `من ${formatAmount(min)} إلى ${formatRiyals(max)}`;
      if (max > 0) return `حتى ${formatRiyals(max)}`;
      if (min > 0) return `من ${formatRiyals(min)}`;
      return "";
    }
    case "sponsoredAd":
      return "";
  }
}

/** The deal between the two (a property, a good) or where the contractor of a project chat stands (chatDealChip). Null for
 *  none, and for a withdrawn or lapsed proposal. */
export function dealChip(about: CardAbout): CardChip | null {
  switch (about.kind) {
    case "property":
    case "listing":
      switch (about.deal?.state) {
        case "proposed":
          return { label: "بانتظار التأكيد", tone: "accent", icon: "hourglass" };
        case "confirmed":
          return { label: "تم الاتفاق", tone: "confirmed", icon: "taskAlt" };
        case "declined":
          return { label: "لم يتم التأكيد", tone: "declined", icon: "highlightOff" };
        default:
          return null;
      }
    case "request":
      if (about.hire === "done") return { label: "اكتمل العمل", tone: "confirmed", icon: "verified" };
      if (about.hire === "hired") return { label: "تم التعاقد", tone: "accent", icon: "handshake" };
      if (about.quote === "pending") return { label: about.mine ? "عرض بانتظار الرد" : "عرضك بانتظار الرد", tone: "amber", icon: "quote" };
      return null;
    case "sponsoredAd":
      return null;
  }
}

/** In «مغلقة», whether the chat goes on (chatFooterChip): «المحادثة مستمرة» for the pair who agreed, «للقراءة فقط» for
 *  everyone else; null while it is open. */
export function footerChip(closedAs: string): CardChip | null {
  if (closedAs === "agreed") return { label: "المحادثة مستمرة", tone: "confirmed", icon: "forum" };
  if (closedAs === "readOnly") return { label: "للقراءة فقط", tone: "faint", icon: "lock" };
  return null;
}

// ---------------------------------------------------------------------------------------------------------------- the card

/** The names the page resolved for one card: its place, and a person's trades (the catalogue's labels for their ids). */
export interface CardNames {
  city: string;
  district: string;
  trades: readonly string[];
}
export const NO_NAMES: CardNames = { city: "", district: "", trades: [] };

export type CardAvatar =
  | { kind: "gone" }
  | { kind: "photo"; src: string }
  | { kind: "letter"; letter: string }
  | { kind: "person" };

export type CardPanel =
  | {
    kind: "listing"; advert: AdvertKind | null; title: string; status: CardChip | null; facts: string; price: string;
    deal: CardChip | null; footer: CardChip | null;
  }
  | { kind: "ad"; lead: string; title: string; status: CardChip | null }
  | { kind: "label"; text: string };

export interface ChatCardView {
  id: string;
  href: string;
  name: string;
  gone: boolean;
  avatar: CardAvatar;
  role: string;
  verified: boolean;
  nafath: boolean;
  /** The person's quiet line: city · ★ rating (count) · trades, each part present only when known; null with nothing. */
  personLine: { city: string; rating: { avg: string; count: number } | null; trades: string } | null;
  time: string;
  last: string;
  unread: number;
  unreadLabel: string | null;
  panel: CardPanel | null;
}

/** The first letter of a name, a whole letter with its marks; null for none, or for a name that is really a number. */
function initialOf(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === "") return null;
  const [first] = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(trimmed);
  const letter = first?.segment ?? "";
  return letter === "" || /[0-9+]/.test(letter) ? null : letter;
}

/** Whom the card names (ChatApi's thread): «حساب غير موجود» once they deleted their account, «أحد المستخدمين» for an account
 *  with no name, else their name. */
export function nameOf(t: Pick<Thread, "otherName" | "otherGone">): string {
  if (t.otherGone) return GONE;
  return t.otherName.trim() || SOMEONE;
}

/**
 * Everything one card draws, from a J1 row and the names the page resolved for it, at `now` (the time is relative). In the app's
 * order and by its rules (ChatCard.build): a people chat's panel is a sponsored ad's line or an old label's, every other chat's
 * the listing's.
 */
export function chatCardView(t: Thread, names: CardNames, now: Date): ChatCardView {
  const advert = advertKindOf(t);
  const chip = chipKindOf(advert);
  const people = chip === "people";
  const about = cardAboutOf(advert, t.about);
  const gone = t.otherGone === true;
  const person = gone || !people ? null : cardPersonOf(t.person);
  // Only closed with both marks, as the app's parser keeps them.
  const closedAs = t.closedAt && (t.closedAs === "agreed" || t.closedAs === "readOnly") ? t.closedAs : "";
  const name = nameOf(t);
  const unread = typeof t.unread === "number" && t.unread > 0 ? t.unread : 0;
  const picture = gone ? "" : safeImageUrl(t.otherImageUrl, "");
  const letter = initialOf(name);
  const trades = person?.contractor ? cardTrades(names.trades) : [];
  const personLine = person && (person.city !== "" || person.rating !== null || trades.length > 0)
    ? {
      city: person.city,
      rating: person.rating ? { avg: person.rating.avg.toFixed(1), count: person.rating.count } : null,
      trades: trades.join(" · "),
    }
    : null;
  return {
    id: t.id,
    href: `/me/chats/${encodeURIComponent(t.id)}`,
    name,
    gone,
    avatar: gone ? { kind: "gone" } : picture !== "" ? { kind: "photo", src: picture }
      : letter !== null ? { kind: "letter", letter } : { kind: "person" },
    role: gone ? "" : roleWord(chip, about, person),
    verified: person?.verified ?? false,
    nafath: person?.nafathVerified ?? false,
    personLine,
    time: arabicRelativeTime(new Date(t.lastMessageAt ?? t.createdAt), now),
    last: t.lastMessageText === "" ? NO_MESSAGES : t.lastMessageText,
    unread,
    unreadLabel: unread > 0 ? (unread > 99 ? "99+" : String(unread)) : null,
    panel: panelOf(t, advert, people, about, closedAs, names),
  };
}

function panelOf(
  t: Thread, advert: AdvertKind | "", people: boolean, about: CardAbout | null, closedAs: string, names: CardNames,
): CardPanel | null {
  const summary = t.projectSummary.trim();
  if (!people) {
    const title = about !== null && about.title !== "" ? about.title
      : summary !== "" ? summary : advert === "" ? "" : ABOUT_UNTITLED[advert];
    return {
      kind: "listing",
      advert: advert === "" ? null : advert,
      title,
      status: about === null ? null : statusChip(about, closedAs),
      facts: about === null ? "" : cardFacts(about, names).join(" · "),
      price: about === null ? "" : cardPrice(about),
      deal: about === null ? null : dealChip(about),
      footer: footerChip(closedAs),
    };
  }
  if (about?.kind === "sponsoredAd" || (about === null && advert === "sponsoredAd")) {
    const ad = about?.kind === "sponsoredAd" ? about : null;
    return {
      kind: "ad",
      lead: ad?.mine ? "بخصوص إعلانك: " : `${ABOUT_LEAD.sponsoredAd}: `,
      title: ad !== null && ad.title !== "" ? ad.title : summary,
      status: ad === null ? null : statusChip(ad),
    };
  }
  if (summary !== "") return { kind: "label", text: `بخصوص: ${summary}` };
  return null;
}
