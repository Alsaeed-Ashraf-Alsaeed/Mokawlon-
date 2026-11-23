// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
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
import { asBool, asList, asNum, asString } from "./parse";
import { decodeSegment, safeMapsUrl } from "@/lib/safe";
import { agoLabel } from "./time";
import {
  MAX_PROJECT_SPEC_ENTRIES,
  projectScopeFrom,
  projectTypeSpec,
  type ProjectScope,
  type ProjectTypeSpec,
} from "@/lib/generated/projectSchema";

/**
 * Where a request stands in its life. Persisted by name, never by index.
 *
 * `open` accepts offers; `inProgress` means an offer was accepted; `completed`
 * means the customer confirmed the work was done; `closed` means the owner took
 * it down without hiring through the app.
 */
export type AskedServiceStatus =
  | "pending"
  | "open"
  | "inProgress"
  | "completed"
  | "closed"
  | "rejected";

const STATUSES: AskedServiceStatus[] = [
  "pending",
  "open",
  "inProgress",
  "completed",
  "closed",
  "rejected",
];

/** `AskedServiceStatus.label` in the Dart. */
export const STATUS_LABEL: Record<AskedServiceStatus, string> = {
  pending: "قيد المراجعة",
  open: "مفتوح",
  inProgress: "قيد التنفيذ",
  completed: "مكتمل",
  closed: "مغلق",
  rejected: "مرفوض",
};

/**
 * Whether an admin still has to look at this project.
 *
 * A project is free text, photos, a budget and a phone number, published to
 * every contractor in the Kingdom — the same exposure a property listing has,
 * and property listings have been reviewed before publication since they
 * existed. `pending` is where every new project starts and `rejected` is where
 * a refused one waits for its owner; neither is on any board.
 */
export const awaitingReview = (s: AskedServiceStatus): boolean =>
  s === "pending" || s === "rejected";

/**
 * A Postgres request's state as a card or a page may print it (0317): exactly the four states
 * `request_shown` holds — open, closed, under way, finished — and nothing read off a row beyond
 * them. `pending` and `rejected`, which the view must never let through, and any state this site
 * does not know, read as `closed`: never as themselves, and never as `open`, which would offer a
 * quote on a project nobody here can name the state of. The app reads an unknown state the same
 * way (`AskedService.fromJson`).
 */
export function shownStatus(s: string): AskedServiceStatus {
  return s === "open" || s === "closed" || s === "inProgress" || s === "completed" ? s : "closed";
}

/**
 * `_statusFrom`. A document with no `status` field — everything written before
 * the lifecycle existed — falls back to what `isOpen` has always meant, so the
 * production backlog keeps reading exactly as it did.
 */
function statusFrom(v: unknown, isOpen: boolean): AskedServiceStatus {
  const raw = asString(v).trim() as AskedServiceStatus;
  if (STATUSES.includes(raw)) return raw;
  // Never `pending`: the back catalogue is already published, and reading it as
  // pending would unpublish the whole board on the day the review queue ships.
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
  /** Why an admin turned the project down, in their words. Shown to the owner
   *  and to nobody else — a rejected project is not on the board, so there is
   *  no one else to show it to. Cleared when the owner resubmits. */
  reviewNote: string;
  /** When the decision was taken. Empty until one exists. */
  reviewedAt: string;
  /** TAKEDOWN (0384, 0511): hidden after a report's review and served only to its owner, who may now replace it with «عدّل وأعد
   *  الإرسال» (the app's `AskedService.takenDown`, which `ownerMayEdit` and the form's `_resubmits` read). Only the new backend's
   *  one-row read for the edit sets it. */
  takenDown: boolean;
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
  /** The pin on the map, where the read carries one (the app's `lat`/`lng`): the customer's own row (D10's), and D2's
   *  `siteLocation`, which the server sends to the contractor with a live hire alone. The form has asked for a pin and
   *  no link since 10 Nov 2026 (00a0fd7f), so a project can have a place and no `locationUrl`. Null, or absent, where
   *  the read has none. */
  lat?: number | null;
  lng?: number | null;
  /** A `kProjectTypes` key, or `""` on every request written before the
   *  catalogue existed. Top-level rather than inside `specs` because both front
   *  ends must know which questions were asked before they can render the
   *  answers. */
  projectType: string;
  /** A `ProjectScope` name, or `""` when unstated. The second axis: عظم بالمواد
   *  and مصنعي are the same work under two different contracts. */
  contractScope: string;
  /** Answers keyed by `SpecField.key`. Flat, and bounded to
   *  `MAX_PROJECT_SPEC_ENTRIES` by `firestore.rules`, which can size a map but
   *  never look inside one. */
  specs: Record<string, unknown>;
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
/** The stored `specs`, as the site will trust it.
 *
 *  Anything that is not a plain object reads as no answers at all — every
 *  document here is writable by any signed-in user, and an array where an
 *  object belongs would otherwise reach `specs[field.key]` on somebody else's
 *  screen. Nulls are dropped: a cleared answer is an absent one, and keeping it
 *  would spend an entry against the rules' ceiling. Mirrors `_specsFrom` in
 *  `asked_service_model.dart`. */
const cleanSpecs = (v: unknown): Record<string, unknown> => {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, value] of Object.entries(v as Record<string, unknown>)) {
    if (value === null || value === undefined) continue;
    if (Object.keys(out).length >= MAX_PROJECT_SPEC_ENTRIES) break;
    out[k] = value;
  }
  return out;
};

const cleanList = (v: unknown, cap: number): string[] =>
  asList(v)
    .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    .map((s) => s.trim())
    .slice(0, cap);

const coordinate = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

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
    // Kept exactly as stored, empty included. This used to fall back to
    // 'الرياض' (as the Dart did), which meant a request with no city *rendered*
    // as Riyadh while no Riyadh filter could ever return it — the displayed
    // city, the stored city and the matchable city all disagreed. Use
    // [locationLabel] to render it.
    location,
    status: statusFrom(e.status, isOpen),
    reviewNote: asString(e.reviewNote),
    reviewedAt: asString(e.reviewedAt),
    takenDown: e.takenDown === true,
    completedAt: asString(e.completedAt),
    applicationsCount: Math.trunc(asNum(e.applicationsCount)),
    views: Math.trunc(asNum(e.views)),
    // `cleanList`, not `asStringList`: the latter stringifies a number, and a
    // stray `3` in this array would render as a trade chip reading "3" that no
    // contractor could ever match. The Dart drops non-strings for that reason.
    services: cleanList(e.services, 5),
    budgetMin: budget(e.budgetMin),
    budgetMax: budget(e.budgetMax),
    images: cleanList(e.images, MAX_REQUEST_IMAGES),
    inspirationImages: cleanList(e.inspirationImages, MAX_REQUEST_IMAGES),
    isUrgent: asBool(e.isUrgent, false),
    // Gated on the way in as well as at render, so a URL that is not a known
    // maps host never enters the model. `safeMapsUrl` is the web's stricter
    // twin of `AskedService.mapsUrlOrEmpty` — it also rejects plain http.
    locationUrl: safeMapsUrl(asString(e.locationUrl)),
    // A number or nothing, as the app's fromJson reads them (`e['lat'] is num`).
    lat: coordinate(e.lat),
    lng: coordinate(e.lng),
    // Kept as stored, unknown keys included: a request written by a newer build
    // must survive a round trip through an older one rather than losing the
    // answers this build could not render.
    projectType: asString(e.projectType).trim(),
    contractScope: asString(e.contractScope).trim(),
    specs: cleanSpecs(e.specs),
  };
}

/** Only an open request takes offers. An in-progress or completed project is
 *  no more on the market than a closed one. */
export const isOpen = (r: AskedServiceModel): boolean => r.status === "open";

/**
 * What to show for a request's city.
 *
 * A request written before the field existed, or by a client whose account had
 * no city, stores an empty `location`. Saying so is the honest rendering: the
 * request genuinely is not filed under any city, and naming one would promise a
 * filter match that cannot happen.
 */
export const locationLabel = (r: AskedServiceModel): string =>
  r.location.trim() || "مدينة غير محددة";

/**
 * The budget as a line of Arabic, or null when none was stated.
 *
 * A single stated bound is a real statement and is rendered as one: a customer
 * who wrote only a ceiling is saying "no more than this", not "exactly this".
 *
 * Western digits, `en-US`, like every other figure in the product — offer
 * prices, the plan board and the city counts all use it.
 * This was the one call site on `ar-SA`, whose numbering system is `arab`, so a
 * request's budget rendered "١٢٬٣٤٥ ريال" while the offers underneath it read
 * "12,345 ريال" — the two numbers a customer is there to compare, in two
 * scripts. Changing the other four instead would be equally consistent and a far
 * larger change; what is not defensible is having both.
 */
export function budgetLabel(r: Pick<AskedServiceModel, "budgetMin" | "budgetMax">): string | null {
  const fmt = (n: number) => n.toLocaleString("en-US");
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

/**
 * The URL id for a request: its date, and deliberately **not** its owner.
 *
 * `goodSlugFor` keys a marketplace listing by `seller__date`, and that is right
 * for a listing — the seller is a business publishing a contact number, and the
 * page shows it with a call button. A project request is the opposite case. The
 * person who posted it is a private individual who has just announced they are
 * about to spend money, their phone is the document's parent id, and this page
 * is public, indexed and listed in the sitemap. The same slug shape would put a
 * scrapeable list of exactly those numbers on the open web, which is the thing
 * `RequestPage` refuses to print in the body.
 *
 * So the date carries the whole identity. It is `DateTime.now().toString()` at
 * microsecond precision, which is unique in practice, and it is also a document
 * *field* — so `getRequestByDate` can find the document without knowing whose
 * it is. See that function for the cost of this choice, which is one indexed
 * equality query instead of a direct read.
 */
export const requestSlugFor = (date: string): string => encodeURIComponent(date);

export const requestSlug = (r: AskedServiceModel): string =>
  requestSlugFor(r.date);

/** The date a slug names, or null when it is not one. */
export function parseRequestSlug(slug: string): string | null {
  const date = decodeSegment(slug).trim();
  return date.length > 0 && date.length <= 40 ? date : null;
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
  return parseStamp(r.date);
}

/**
 * Reads one of this database's timestamp strings back into an instant.
 *
 * Two shapes are in circulation and they mean different things:
 *
 *   `2026-07-15 19:33:53.661033`    Dart's `DateTime.now().toString()`, and
 *                                   `riyadhStamp` — *local Riyadh time*, no zone
 *   `2026-07-15 16:33:53.661Z`      the UTC form earlier web builds wrote
 *
 * Handed to `new Date()` unqualified, the first is interpreted in whatever zone
 * the runtime happens to be in — UTC on Vercel — which reads every phone-written
 * timestamp three hours late. That is enough to flip "اليوم" to "أمس" on a
 * request posted this evening, and to keep a sponsored ad live three hours past
 * its own expiry. So a stamp with no zone is read as Riyadh, which is the clock
 * that actually wrote it; one that carries `Z` or an offset is left alone.
 *
 * Returns null for anything unparseable, and callers render nothing rather than
 * "Invalid Date".
 */
export function parseStamp(raw: string | null | undefined): Date | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  const iso = s.replace(" ", "T");
  const zoned = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : `${iso}+03:00`;
  const d = new Date(zoned);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * The document id for a new request, and the sort key every listing orders by.
 *
 * The inverse of {@link requestDate}, and it has to match what
 * `DateTime.now().toString()` writes in Dart — `2026-09-02 18:55:12.123456`: a
 * space rather than the ISO `T`, and six fractional digits. Anything else sorts
 * into the wrong place in a collection ordered lexicographically by this string.
 *
 * Fixed to Riyadh rather than the browser's own zone, which is the one place
 * this deliberately improves on the port. Dart writes device-local time, and a
 * phone in Saudi Arabia *is* Riyadh; a browser is not, and a visitor in London
 * writing their local clock would file a request that sorts three hours into
 * the past and reads as stale on a board it has just joined.
 */
export function riyadhStamp(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const at = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  // Six fractional digits, as Dart writes microseconds. JavaScript has only
  // milliseconds, so the last three are zeros rather than invented precision.
  const micros = String(now.getMilliseconds()).padStart(3, "0") + "000";
  return (
    `${at("year")}-${at("month")}-${at("day")} ` +
    `${at("hour")}:${at("minute")}:${at("second")}.${micros}`
  );
}

/** "اليوم", "منذ 3 أيام", "منذ شهرين" — or null when the date will not parse.
 *  The ladder itself lives in `time.ts` now that ads and listings climb it
 *  too. */
export function postedLabel(r: AskedServiceModel, now = new Date()): string | null {
  return agoLabel(requestDate(r), now);
}

/** This request's catalogue entry, or null when it names a type this build does
 *  not know — and for the whole back catalogue, which names none. Mirrors
 *  `AskedService.spec`. */
export function specOf(r: AskedServiceModel): ProjectTypeSpec | null {
  return projectTypeSpec(r.projectType);
}

/** The contract asked for, degrading to the scope whose questions are the
 *  superset so an unrecognised value never hides answers actually given. */
export function scopeOf(r: AskedServiceModel): ProjectScope {
  return projectScopeFrom(r.contractScope);
}

/** Whether this request was posted through the catalogue at all. False for the
 *  back catalogue, which is the honest reading: those are a paragraph and a
 *  city, and a contractor opening one still has to phone. */
export function hasBrief(r: AskedServiceModel): boolean {
  return specOf(r) !== null;
}
