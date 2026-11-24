// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عرضي على هذا المشروع» (/me/offers/[id]): what the page draws and in what order, decided from the server's two reads
// (D2: the project, with its location to the hired contractor alone; D12: the caller's own quote) — the app's
// my_quote_page.dart and the contractor side of applications_section.dart (74970d0a), with project_strip.dart and
// project_site_map_card.dart. Pure: no React, no database; the page and its tests both read it.
import { isLive, visitsOver, canWithdraw } from "@/lib/models/application";
import { startOf } from "@/lib/models/projectPage";
import { mapsUrlOrEmpty } from "@/lib/api/mapsUrl";
import { insideKingdom } from "@/lib/maps";
import { safeMapsUrl } from "@/lib/safe";
import { projectLabelOf } from "@/lib/models/chatOpen";
import { canOpenByHire } from "@/components/me/myOffers/openByHire";
import { riyals } from "@/lib/models/offerBreakdown";
import { PROJECT_SCOPE_LABEL, projectTypeSpec, type ProjectScope } from "@/lib/generated/projectSchema";
import {
  NOT_PICKED_LOCK_LINE,
  REFUSED_LOCK_LINE,
  WITHDRAWN_LOCK_LINE,
  answersShown,
  commissionLine,
  notPicked,
  type JourneyPieces,
  type MyQuote,
} from "@/lib/models/quoteJourney";

/** The page's title (the app's app bar). */
export const MY_QUOTE_TITLE = "عرضي على هذا المشروع";

/** The project's state as D2 shows it (request_shown, 0317). */
export type ShownStatus = "open" | "closed" | "inProgress" | "completed";

/** The site's pin and maps link, as D2 tells the contractor with a live hire, and nobody else. */
export interface SiteLocation {
  lat: number | null;
  lng: number | null;
  url: string;
}

/** What the page reads of the project (core's D2 body, narrowed to what it draws). */
export interface ProjectRead {
  id: string;
  slug: string | null;
  details: string;
  status: ShownStatus;
  applicationsCount: number;
  budgetMin: number | null;
  budgetMax: number | null;
  projectTypeKey: string | null;
  contractScope: string | null;
  /** The poster's first name and nothing else of them (D2's `posterFirstName`, 0318); none or blank where the project names no one. */
  posterFirstName?: string;
  sitePhotos: string[];
  specs: Record<string, unknown>;
  siteLocation: SiteLocation | null;
  /** The catalogue's names for the project's city, district and trades. */
  city: string | null;
  district: string | null;
  trades: string[];
}

/** The project's card at the page's top (project_strip.dart): its first photo, its title, its place, the customer's
 *  budget and «عرض المشروع», opening the project's public page. */
export interface ProjectStripView {
  href: string;
  photo: string;
  title: string;
  place: string;
  budget: string;
}

/** «مدينة غير محددة» for a project filed under no city (the app's locationLabel). */
export const cityLabel = (city: string | null): string => (city && city.trim() ? city.trim() : "مدينة غير محددة");

/** The price box's words as one line (project_card.dart's projectPriceSentence): «من 20,000 إلى 40,000 ريال», «حتى …»,
 *  «من …», the one amount where both bounds are the same; null where no budget was stated. */
export function projectPriceSentence(min: number | null, max: number | null): string | null {
  const lo = min !== null && min > 0 ? min : 0;
  const hi = max !== null && max > 0 ? max : 0;
  let lines: string[] | null = null;
  if (lo > 0 && hi > 0) lines = lo === hi ? [riyals(hi)] : [`من ${riyals(lo)}`, `إلى ${riyals(hi)}`];
  else if (hi > 0) lines = [`حتى ${riyals(hi)}`];
  else if (lo > 0) lines = [`من ${riyals(lo)}`];
  return lines ? `${lines.join(" ")} ريال` : null;
}

/** The strip, as the app builds it: the project type's label, else the trades, else «طلب مشروع» (projectCardTitle); the
 *  contract it asks for, then where (projectCardPlace); «ميزانية العميل: …» or «بدون ميزانية». */
export function projectStripOf(p: ProjectRead): ProjectStripView {
  const spec = projectTypeSpec(p.projectTypeKey);
  const title = spec?.label ?? (p.trades.length > 0 ? p.trades.join(" · ") : "طلب مشروع");
  const raw = (p.contractScope ?? "").trim();
  // Only a scope this build knows: projectScopeFrom reads anything else as the widest, a guess printed as a fact.
  const scope = Object.prototype.hasOwnProperty.call(PROJECT_SCOPE_LABEL, raw) ? PROJECT_SCOPE_LABEL[raw as ProjectScope] : "";
  const district = (p.district ?? "").trim();
  const where = district ? `${cityLabel(p.city)}، ${district}` : cityLabel(p.city);
  return {
    href: `/requests/${encodeURIComponent(p.slug ?? p.id)}`,
    photo: p.sitePhotos[0] ?? "",
    title,
    place: scope ? `${scope} · ${where}` : where,
    budget: `ميزانية العميل: ${projectPriceSentence(p.budgetMin, p.budgetMax) ?? "بدون ميزانية"}`,
  };
}

/** Who is reading: a contractor whose page this is, or anybody else (a customer's account, the project's own customer),
 *  for whom the app's section draws nothing of a quote (`_isContractor`, `_isOwner`). */
export interface Reader {
  contractor: boolean;
  /** The project is the reader's own. */
  own: boolean;
  /** The reader's account, as the read that answered for them names it: whose draft the quote sheet keeps in this browser. */
  accountId?: string;
}

/** The lock under the contractor's own quote where none may be filed or edited, or null where one may (the app's
 *  myQuoteLockLine): a quote closed for good first — not picked (0485), refused, withdrawn (0510) — whatever the project says,
 *  then a project off the market. Not asked of a hired quote: its page draws no lock. */
export function myQuoteLockLine(quote: MyQuote | null, status: ShownStatus): string | null {
  if (quote !== null && notPicked(quote)) return NOT_PICKED_LOCK_LINE;
  if (quote?.status === "rejected") return REFUSED_LOCK_LINE;
  if (quote?.status === "withdrawn") return WITHDRAWN_LOCK_LINE;
  if (status === "open") return null;
  return status === "completed" ? "اكتمل هذا المشروع ولم يعد يستقبل عروضًا" : "لم يعد هذا الطلب يستقبل عروضًا";
}

/** The bar fixed at the page's bottom (design C; the app's QuoteBarDoor): «تعديل عرضك» — «تقديم عرض سعر» before a quote
 *  is filed — while no lock stands (myQuoteLockLine) and the quote is not hired; and «سحب العرض» beside it while the quote
 *  waits on an open project. A quote closed for good — not picked, refused, withdrawn — has neither door. Null when the bar
 *  offers neither: no bar. */
export interface BarDoors {
  apply: boolean;
  /** Whether a quote is filed: «تعديل عرضك» rather than «تقديم عرض سعر». */
  filed: boolean;
  withdraw: boolean;
}

export function barDoors(reader: Reader, quote: MyQuote | null, status: ShownStatus): BarDoors | null {
  if (!reader.contractor || reader.own) return null;
  const open = status === "open";
  // Never on a quote closed for good — not picked (0485), refused or withdrawn (0510) — even on a project read open.
  const apply = myQuoteLockLine(quote, status) === null && quote?.status !== "approved";
  const withdraw = quote !== null && canWithdraw(quote) && open;
  return apply || withdraw ? { apply, filed: quote !== null, withdraw } : null;
}

/** The lock line under the quote, where its edit would be (the app's `myQuoteLock`): a quote closed for good — another was
 *  picked over it, the customer refused it, its contractor withdrew it — and a project off the market, which takes no offers
 *  and no edits (myQuoteLockLine). None under a hired quote, and none for a reader who is not this page's contractor. */
export function lockLine(reader: Reader, quote: MyQuote | null, status: ShownStatus): string | null {
  if (!reader.contractor || reader.own || quote?.status === "approved") return null;
  return myQuoteLockLine(quote, status);
}

/** The site visit's card, in the visit's step: on a live quote (an offer never expires, 16 Nov 2026), until the project's
 *  work has ended — finished, or cancelled (a closed project under the hired quote) — the app's isActionableAt and
 *  _visitsOver. */
export const visitShown = (quote: MyQuote, status: ShownStatus): boolean => isLive(quote) && !visitsOver(quote, status);

/** «قيّم العميل», once the contractor's hire has ended — finished, or cancelled — (the app's _partyReviewDue); whether one
 *  may be written is the card's own read (F5). */
export const ratingDue = (quote: MyQuote | null, status: ShownStatus): boolean =>
  quote !== null && quote.status === "approved" && visitsOver(quote, status);

/** «فتح المحادثة», the page's second card, once the customer accepted the quote (17 Nov 2026: «second card»), on a
 *  project the API names, whose conversation is found by the hire (the app's `canOpen(_customerParty)`). */
export const hiredChatShown = (quote: MyQuote | null, requestId: string): boolean =>
  quote?.status === "approved" && canOpenByHire(requestId);

/** «موقع المشروع» (project_site_map_card.dart): the city, the district, the customer's notes on getting there, the map
 *  where a pin can be drawn, and «افتح في الخرائط» where there is a link to open. */
export interface SiteCardView {
  /** The pin, when one inside the Kingdom can be drawn on a map. */
  pin: { lat: number; lng: number } | null;
  /** What «افتح في الخرائط» opens: the customer's link when it is a maps link, else the pin's; "" for none. */
  mapsUrl: string;
  city: string;
  district: string;
  access: string;
}

/** The maps link the card opens (location_picker.dart's propertyMapsUrl): the link the customer gave when it passes the
 *  app's maps hosts — and the site's stricter gate for an href in a browser (safeMapsUrl: https, the maps hosts) — else
 *  one built from the pin, else nothing. */
export function siteMapsUrl(site: SiteLocation): string {
  const pasted = safeMapsUrl(mapsUrlOrEmpty(site.url));
  if (pasted) return pasted;
  if (site.lat !== null && site.lng !== null) return `https://www.google.com/maps/search/?api=1&query=${site.lat}%2C${site.lng}`;
  return "";
}

/**
 * The location's card, only to the contractor whose offer the customer accepted (the owner, 16 Nov 2026, first-hand:
 * «the location should be available only after the offer accepted»): D2 tells the contractor with a live hire and nobody
 * else, and the page draws it under the hired quote alone, where there is a pin or a usable link (the app's
 * hasSiteLocation). Null: no card, not even its heading.
 */
export function siteCardOf(p: ProjectRead, quote: MyQuote | null): SiteCardView | null {
  const site = p.siteLocation;
  if (!site || quote?.status !== "approved") return null;
  const hasPin = site.lat !== null && site.lng !== null;
  if (!hasPin && mapsUrlOrEmpty(site.url) === "") return null;
  const notes = p.specs.accessNotes;
  return {
    pin: hasPin && insideKingdom(site.lat, site.lng) ? { lat: site.lat as number, lng: site.lng as number } : null,
    mapsUrl: siteMapsUrl(site),
    city: cityLabel(p.city),
    district: (p.district ?? "").trim(),
    access: typeof notes === "string" ? notes.trim() : "",
  };
}

/** The cards of the page, top to bottom (the owner, 17 Nov 2026: the project's card, «فتح المحادثة» second once the
 *  quote is accepted, the quote, and «موقع المشروع» last). No payment plan's card: the milestones agreed in the chat
 *  replace it (the owner, 18 Nov 2026; the app's 55877fb5). */
export type CardKey = "project" | "chat" | "journey" | "lock" | "rating" | "site";

/** Everything the page draws, decided once from its two reads. */
export interface MyQuotePageView {
  requestId: string;
  strip: ProjectStripView;
  status: ShownStatus;
  isOpen: boolean;
  applicationsCount: number;
  /** J2's summary for «فتح المحادثة»: the details on one line, cut at 80 (projectLabelOf). */
  projectSummary: string;
  /** The customer's name for «قيّم <name>» on the contractor's rating box: the poster's first name, '' where none (the app's `askedService.posterFirstName`). */
  customerName: string;
  /** What the quote sheet is given of the project (EditMyOffer; 4c4af9409): the customer's budget (0 for a bound not stated),
   *  «موعد البدء» as the customer chose it, and whose draft the sheet keeps in this browser ('' keeps none). */
  sheet: { budgetMin: number; budgetMax: number; startWindow: string | null; draftAccount: string };
  quote: MyQuote | null;
  pieces: JourneyPieces;
  /** An accepted offer's commission, in its last step. */
  commission: string | null;
  chat: boolean;
  lock: string | null;
  rating: boolean;
  site: SiteCardView | null;
  bar: BarDoors | null;
  cards: CardKey[];
}

/**
 * What the contractor's rating box names, from the project as D2 reads it: the customer by the poster's first name (the app's
 * `askedService.posterFirstName`, '' where the project names no one: the box then says «قيّم العميل») and the project by its details on
 * one line, cut at 80 (`projectLabelOf`; the box then draws it as its chip, none when blank). ONE function for the two pages that open
 * the box from a project they read (this one, and the hired contractor's plan page), so both name the customer and the project in the same
 * words from the same source (the owner, 24 Nov 2026: every project rating box the same).
 */
export function ratingNamesOf(p: Pick<ProjectRead, "details" | "posterFirstName">): { customerName: string; projectSummary: string } {
  return { projectSummary: projectLabelOf(p.details), customerName: (p.posterFirstName ?? "").trim() };
}

export function myQuotePageOf(p: ProjectRead, quote: MyQuote | null, reader: Reader): MyQuotePageView {
  const mine = reader.contractor && !reader.own;
  // The quote's own section is the page's contractor's alone (the app's `_isContractor`); a quote of the reader's is
  // proof enough that they are.
  const q = mine ? quote : null;
  const commission = q ? commissionLine(q) : null;
  const pieces: JourneyPieces = {
    answers: q !== null && answersShown(q),
    visit: q !== null && visitShown(q, p.status),
    outcome: commission !== null,
  };
  const chat = hiredChatShown(q, p.id);
  const lock = lockLine(reader, q, p.status);
  const rating = ratingDue(q, p.status);
  const site = mine ? siteCardOf(p, q) : null;
  const cards: CardKey[] = ["project"];
  if (chat) cards.push("chat");
  if (q) cards.push("journey");
  if (lock) cards.push("lock");
  if (rating) cards.push("rating");
  if (site) cards.push("site");
  return {
    requestId: p.id,
    strip: projectStripOf(p),
    status: p.status,
    isOpen: p.status === "open",
    applicationsCount: p.applicationsCount,
    ...ratingNamesOf(p),
    sheet: { budgetMin: p.budgetMin ?? 0, budgetMax: p.budgetMax ?? 0, startWindow: startOf(p.specs), draftAccount: reader.accountId ?? "" },
    quote: q,
    pieces,
    commission,
    chat,
    lock,
    rating,
    site,
    bar: barDoors(reader, q, p.status),
    cards,
  };
}
