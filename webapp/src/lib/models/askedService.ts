/**
 * A customer's project request, ported from
 * `mobile-app/lib/data/models/asked_service_model.dart`.
 *
 * Stored at `users/{customerPhone}/askedServices/{date}` and read through a
 * **collection-group** query, so — exactly as with `goods` — the document id is
 * a date string and the owner is in the parent path rather than reliably in the
 * payload.
 *
 * This is the third side of the marketplace. `users` is who will do the work,
 * `goods` is what it will be built from, and this is the work itself.
 */
import { asBool, asList, asNum, asString, asStringList } from "./parse";
import { safeMapsUrl } from "@/lib/safe";

/**
 * Where a request stands in its life. Persisted by name, never by index.
 *
 * `open` accepts offers; `inProgress` means an offer was accepted; `completed`
 * means the customer confirmed the work was done; `closed` means the owner took
 * it down without hiring through the app.
 */
export type AskedServiceStatus =
  | "open"
  | "inProgress"
  | "completed"
  | "closed";

const STATUSES: AskedServiceStatus[] = [
  "open",
  "inProgress",
  "completed",
  "closed",
];

/** `AskedServiceStatus.label` in the Dart. */
export const STATUS_LABEL: Record<AskedServiceStatus, string> = {
  open: "مفتوح",
  inProgress: "قيد التنفيذ",
  completed: "مكتمل",
  closed: "مغلق",
};

/**
 * `_statusFrom`. A document with no `status` field — everything written before
 * the lifecycle existed — falls back to what `isOpen` has always meant, so the
 * production backlog keeps reading exactly as it did.
 */
function statusFrom(v: unknown, isOpen: boolean): AskedServiceStatus {
  const raw = asString(v).trim() as AskedServiceStatus;
  if (STATUSES.includes(raw)) return raw;
  return isOpen ? "open" : "closed";
}

/** `kMaxRequestImages`. The cap `firestore.rules` enforces, applied again here
 *  so no parse path can produce a request carrying more photos than the page
 *  lays out. */
export const MAX_REQUEST_IMAGES = 6;

export interface AskedServiceModel {
  /** The parent document's id — the customer's phone. Authoritative, because
   *  the payload's own `customerPhone` predates the rule that checks it. */
  customerPhone: string;
  /** Document id: the creation date string, and the sort key. */
  date: string;
  customerName: string;
  customerImageUrl: string;
  serviceDetails: string;
  location: string;
  status: AskedServiceStatus;
  completedAt: string;
  applicationsCount: number;
  views: number;
  services: string[];
  /** Saudi riyals. `0` on either bound means "not stated", which is honest —
   *  a customer who has not priced the job should not have to invent a number. */
  budgetMin: number;
  budgetMax: number;
  /** Photos of the site as it is now. */
  images: string[];
  /** Photos of work somebody else already did — the target, not the site. A
   *  separate field on purpose: merging the two gives a contractor a gallery
   *  they cannot read. */
  inspirationImages: string[];
  isUrgent: boolean;
  /** Already gated to known maps hosts. Empty when the stored value was not
   *  one, so nothing downstream has to remember to check. */
  locationUrl: string;
}

/** `_budget`: negatives read as unstated. They cannot be typed into the form,
 *  but every document here is writable by any signed-in user, so a budget of
 *  -1 must not become a range the page renders. */
const budget = (v: unknown): number => {
  const n = asNum(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Non-empty strings only, trimmed. Anything else is dropped rather than
 *  stringified — a stray number in `services` would render as a trade chip
 *  reading "3" and would never match a contractor. */
const cleanList = (v: unknown, cap: number): string[] =>
  asList(v)
    .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    .map((s) => s.trim())
    .slice(0, cap);

export function askedServiceFromJson(
  e: Record<string, unknown>,
  opts: { id?: string; customerPhone?: string } = {},
): AskedServiceModel {
  const isOpen = asBool(e.isOpen, true);
  const location = asString(e.location).trim();

  return {
    customerPhone: opts.customerPhone ?? asString(e.customerPhone),
    date: opts.id ?? asString(e.date),
    customerName: asString(e.customerName),
    customerImageUrl: asString(e.customerImageUrl),
    serviceDetails: asString(e.serviceDetails),
    // `asNonEmptyString(..., fallback: 'الرياض')` in the Dart.
    location: location || "الرياض",
    status: statusFrom(e.status, isOpen),
    completedAt: asString(e.completedAt),
    applicationsCount: Math.trunc(asNum(e.applicationsCount)),
    views: Math.trunc(asNum(e.views)),
    services: asStringList(e.services).map((s) => s.trim()).slice(0, 5),
    budgetMin: budget(e.budgetMin),
    budgetMax: budget(e.budgetMax),
    images: cleanList(e.images, MAX_REQUEST_IMAGES),
    inspirationImages: cleanList(e.inspirationImages, MAX_REQUEST_IMAGES),
    isUrgent: asBool(e.isUrgent, false),
    // Gated on the way in as well as at render, so a URL that is not a known
    // maps host never enters the model. `safeMapsUrl` is the web's stricter
    // twin of `AskedService.mapsUrlOrEmpty` — it also rejects plain http.
    locationUrl: safeMapsUrl(asString(e.locationUrl)),
  };
}

/** Only an open request takes offers. An in-progress or completed project is
 *  no more on the market than a closed one. */
export const isOpen = (r: AskedServiceModel): boolean => r.status === "open";

export const hasBudget = (r: AskedServiceModel): boolean =>
  r.budgetMin > 0 || r.budgetMax > 0;

/**
 * The budget as a line of Arabic, or null when none was stated.
 *
 * A single stated bound is a real statement and is rendered as one: a customer
 * who wrote only a ceiling is saying "no more than this", not "exactly this".
 */
export function budgetLabel(r: AskedServiceModel): string | null {
  const fmt = (n: number) => new Intl.NumberFormat("ar-SA").format(n);
  if (r.budgetMin > 0 && r.budgetMax > 0) {
    return r.budgetMin === r.budgetMax
      ? `${fmt(r.budgetMin)} ريال`
      : `${fmt(r.budgetMin)} – ${fmt(r.budgetMax)} ريال`;
  }
  if (r.budgetMax > 0) return `حتى ${fmt(r.budgetMax)} ريال`;
  if (r.budgetMin > 0) return `من ${fmt(r.budgetMin)} ريال`;
  return null;
}

/**
 * A short title for a request, which has no title field of its own.
 *
 * The trades come first when there are any, because "كهربائي · سباك" tells a
 * contractor whether to read on and the first line of free text often does not.
 * Falling back to the details keeps uncategorised requests — the whole back
 * catalogue — from rendering as a page of identical headings.
 */
export function requestTitle(r: AskedServiceModel): string {
  if (r.services.length > 0) return r.services.join(" · ");
  const firstLine = r.serviceDetails.split("\n")[0]?.trim() ?? "";
  if (firstLine) return firstLine.length > 70 ? `${firstLine.slice(0, 70)}…` : firstLine;
  return "طلب مشروع";
}

/** A stable URL id from the two values that key a request document. Same
 *  shape, and the same reasoning, as `goodSlugFor`. */
export const requestSlugFor = (customerPhone: string, date: string): string =>
  `${encodeURIComponent(customerPhone)}__${encodeURIComponent(date)}`;

export const requestSlug = (r: AskedServiceModel): string =>
  requestSlugFor(r.customerPhone, r.date);

export function parseRequestSlug(
  slug: string,
): { customerPhone: string; date: string } | null {
  const i = slug.indexOf("__");
  if (i <= 0) return null;
  return {
    customerPhone: decodeURIComponent(slug.slice(0, i)),
    date: decodeURIComponent(slug.slice(i + 2)),
  };
}

/**
 * `date` is `DateTime.now().toString()` — "2024-03-11 09:42:17.123456", which
 * is *not* ISO-8601: the separator is a space, not a `T`. `new Date()` parses
 * it on V8 anyway, but not by specification, so the separator is normalised
 * first rather than relied upon.
 *
 * Returns null for anything unparseable, and callers render nothing rather than
 * "Invalid Date".
 */
export function requestDate(r: AskedServiceModel): Date | null {
  const raw = r.date.trim();
  if (!raw) return null;
  const d = new Date(raw.replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "اليوم", "منذ 3 أيام", "منذ شهرين" — or null when the date will not parse.
 *
 *  Arabic has a dual, so one/two/many are three forms rather than a count and a
 *  noun. Same treatment `responseLabel` gives the response-time badge. */
export function postedLabel(r: AskedServiceModel, now = new Date()): string | null {
  const d = requestDate(r);
  if (!d) return null;
  const days = Math.floor((now.getTime() - d.getTime()) / 86_400_000);
  if (days < 0) return "اليوم";
  if (days === 0) return "اليوم";
  if (days === 1) return "أمس";
  if (days === 2) return "منذ يومين";
  if (days < 11) return `منذ ${days} أيام`;
  if (days < 30) return `منذ ${days} يوماً`;
  const months = Math.floor(days / 30);
  if (months === 1) return "منذ شهر";
  if (months === 2) return "منذ شهرين";
  if (months < 11) return `منذ ${months} أشهر`;
  const years = Math.floor(days / 365);
  if (years <= 1) return "منذ سنة";
  if (years === 2) return "منذ سنتين";
  return `منذ ${years} سنوات`;
}
