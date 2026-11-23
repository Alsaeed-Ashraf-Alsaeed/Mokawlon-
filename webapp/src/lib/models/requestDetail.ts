// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A project request's own page, as both databases give it (7b) — the requests twin of
 * `propertyDetail.ts` and `listingDetail.ts`, whose headers argue the shape.
 *
 * The page took the whole Firestore `AskedServiceModel`, and four of its widgets took the
 * CUSTOMER'S PHONE: the view counter, the save toggle, the offer form and the report menu
 * all write Firestore keyed by `{customerPhone}/{date}`, so the number of a private person
 * who has just announced they are about to spend money is in the RSC payload of an indexed
 * page today. Core's D2 has no such number — `request-detail.ts` says in terms that there
 * is none to publish — so a Postgres page cannot have those widgets, and must not gain the
 * number in order to.
 *
 * So both databases map INTO this shape, the page reads nothing else, and the key list is
 * pinned, literally, in `request-detail.test.ts`.
 *
 * ## What only a Firestore page carries, until the write flip
 *
 *  - `writeKey`: `{customerPhone, date}`, what the four widgets are keyed by. `null` on
 *    Postgres, and `pageActions` below is where the page asks which widgets a view can
 *    support — a decision a test can reach, as `pageWidgets` is for properties.
 *  - `customerName`, which only the offer form uses, and which goes with the key.
 *
 * ## What only a Postgres page carries
 *
 *  - `quoteKey`: the project's id, what the offer form files a quote against while visitors
 *    sign in on the new backend (W-2s: D12–D14 by the project's address), what the save
 *    toggle saves there (W-2u: L2 and L3), and what the view counter counts (W-2x: D8). The
 *    board's API answers it to anybody (D1, D2), and the page's own address falls back to it
 *    when there is no slug. `null` on Firestore.
 *
 * ## What NEITHER carries
 *
 * The maps link and the coordinate. The page dropped them deliberately (a request's
 * location is a person's, not a product's) and core never sends them; keeping the field
 * out of this shape is what stops the next edit re-adding one from the Firestore document.
 */
import {
  askedServiceFromJson, budgetLabel, locationLabel, requestDate, requestSlugFor, requestTitle, scopeOf, shownStatus,
  specOf, type AskedServiceModel, type AskedServiceStatus,
} from "./askedService";
import { requestCompleteness, type RequestReadiness } from "./completeness";
import {
  PROJECT_SCOPE_LABEL, projectScopeFrom, projectTypeSpec, sectionsFor,
} from "@/lib/generated/projectSchema";
import type { RequestDetail as CoreDetail } from "../../../../backend/core/src/request-detail.ts";
import { priceSentence, scopeLabelOf, startOf } from "./projectPage";
import { projectCardTitle } from "./requestCard";

export interface RequestDetailView {
  /** The page's own path, which is also its canonical URL. */
  canonicalPath: string;
  title: string;
  /** The description as the customer typed it; `''` when they left it blank. Public (0316). */
  details: string;
  /** The city as a person reads it, «مدينة غير محددة» when none is known. */
  place: string;
  /** The city alone when there is one, for a metadata title that omits it rather than saying so. */
  city: string | null;
  budget: string | null;
  postedAt: Date | null;
  status: AskedServiceStatus;
  isUrgent: boolean;
  applicationsCount: number;
  views: number;
  /** The trades asked for, as labels — each links to the directory. */
  trades: string[];
  sitePhotos: string[];
  inspirationPhotos: string[];
  /** The catalogue's reading of the answers: type, scope and the sections that have any. */
  brief: RequestBrief | null;
  /** The completeness bucket, or `null` where the page cannot compute one. */
  readiness: RequestReadiness | null;
  /** Firestore only: what the view counter, the save toggle, the offer form and the report menu are keyed by. */
  writeKey: { customerPhone: string; date: string } | null;
  /** Firestore only: shown to the contractor filling the offer form. */
  customerName: string | null;
  /** Postgres only: the project's id, what the offer form files against, the save toggle saves and the view counter
   *  counts on the new backend (W-2s, W-2u, W-2x). */
  quoteKey: string | null;
  /**
   * The poster's first name on a Postgres row (0318; the owner, 29 September 2026), the one thing
   * of the customer it shows; `null` where there is none, and on a Firestore row, whose board is
   * the live site's and unchanged.
   */
  poster: string | null;
  /**
   * G2 (0382; the owner, 6 Nov: shown to everyone): the stars contractors gave the customer as a customer — the average
   * (null when unrated) and the count. Postgres only; `null` on a Firestore row.
   */
  posterRating: { average: number | null; count: number } | null;
  /**
   * G2's list (0391; the owner, 9 Nov, items 15 and 17: "a rate and comment"): the newest of those ratings, each its
   * stars, comment and the customer's own reply, and the cursor to the rest. Never who wrote them. Postgres only;
   * `null` on a Firestore row.
   */
  posterReviews: { items: PosterReviewView[]; nextCursor: string | null } | null;
  /**
   * The customer's budget as the page already says it (`budget`, `face.price`), as numbers, for the offer sheet (4c4af9409): beside
   * its «السعر الإجمالي» as «ميزانية العميل», and under it the verdict the customer reads on that offer's card. 0 for a bound the
   * customer did not state. Nothing is disclosed that the page does not show.
   */
  budgetMin: number;
  budgetMax: number;
  /**
   * What design F writes that the fields above do not say (projectPage.ts, requestCard.ts): the title on the photo (the
   * app's `projectCardTitle`: the project type's name, else the trades, else «طلب مشروع»), the price in words («من … إلى
   * … ريال»), the contract's name where it is one this build knows, the district, the poster's picture (D2's
   * `posterImageUrl`, the one their public profile shows through this project: S-C3, public), and the start the customer
   * chose. Each null where the row has none — the district and the picture always on a Firestore row.
   */
  face: {
    title: string; price: string | null; scope: string | null; district: string | null; picture: string | null; start: string | null;
  };
}

/**
 * One of the customer's ratings as a customer: the stars, the comment, the customer's reply. Carried, and drawn nowhere
 * here: the app's project page draws no rating of its customer (a115085a; the owner, 10 Nov 2026: «remove the ratings
 * from that page it should be in the user details page only»), and its model keeps the fields all the same
 * (asked_service_model.dart `posterRating`, `posterReviews`), as this view does.
 */
export interface PosterReviewView {
  rate: number;
  body: string;
  reply: string | null;
  /** When it was written, ISO. */
  when: string;
}

/** Core's page of them (D2's three, or «عرض المزيد»'s next) as the page's shape. */
export function posterReviewViews(items: readonly { rate: number; body: string; reply: string | null; writtenAt: string }[]): PosterReviewView[] {
  return items.map((r) => ({ rate: r.rate, body: r.body, reply: r.reply, when: r.writtenAt }));
}

export interface RequestBrief {
  typeLabel: string;
  scopeLabel: string;
  sections: { title: string; rows: { label: string; value: string }[] }[];
}

/** Which of the page's writing widgets a view can support. */
export interface PageActions {
  /** Count this view, save it to a shortlist, offer a price, report it — Firestore writes, but for the first three in a
   *  build for the new backend, which the API takes by the project's id. */
  countView: boolean;
  save: boolean;
  offer: boolean;
  report: boolean;
}

/**
 * The page decides its widgets here, where a test reaches the decision.
 *
 * Every one of the four writes Firestore by `{customerPhone}/{date}`, so all four stand or
 * fall with the write key — and an open request is the only one that takes an offer, which
 * the Firestore page already said. In a build for the new backend (`signIn` "api") the offer
 * is the API's instead (W-2s), by the project's id, so it stands with `quoteKey`: a Firestore
 * page there has no id to file against, and a Postgres page in a Firebase build no document.
 * The save is the API's there too (W-2u), by the same id, on a project in any state the page
 * shows, as on Firebase, and so is the view counter (W-2x, D8): the server counts a signed-in
 * visitor once a day and not the project's own customer.
 */
export function pageActions(v: RequestDetailView, signIn: "api" | "firebase"): PageActions {
  const writable = v.writeKey !== null;
  return {
    countView: signIn === "api" ? v.quoteKey !== null : writable,
    save: signIn === "api" ? v.quoteKey !== null : writable,
    offer: (signIn === "api" ? v.quoteKey !== null : writable) && v.status === "open",
    report: writable,
  };
}

const given = (s: string | null | undefined): string | null =>
  (s === null || s === undefined || s.trim() === "" ? null : s.trim());

/**
 * THE BRIEF, read from the catalogue and never by walking the stored answers.
 *
 * One definition for both databases, because it is the page's rendering of the same
 * questions: a key written by a newer build shows as nothing rather than as a Latin
 * identifier on a public page, an answer whose question this build no longer asks is not a
 * fact about this request any more, and the sections keep the form's own order.
 */
export function briefOf(
  projectTypeKey: string | null, contractScope: string | null, specs: Record<string, unknown>,
): RequestBrief | null {
  const spec = projectTypeSpec(projectTypeKey ?? "");
  if (!spec) return null;
  const scope = projectScopeFrom(contractScope ?? "");
  return {
    typeLabel: spec.label,
    scopeLabel: PROJECT_SCOPE_LABEL[scope],
    sections: sectionsFor(spec, scope)
      .map((section) => ({
        title: section.title,
        rows: section.fields
          .map((f) => ({ label: f.label, value: answerText(specs[f.key], f.unit) }))
          .filter((r) => r.value !== ""),
      }))
      .filter((section) => section.rows.length > 0),
  };
}

/**
 * Answers the form no longer offers and a reader never sees: no tax is asked or shown (the app's
 * `kRetiredProjectAnswers`, project_schema.dart; the owner, 18 Nov 2026). A project stored before keeps the value in its
 * record; the page leaves it out of the list.
 */
export const RETIRED_PROJECT_ANSWERS: ReadonlySet<string> = new Set(["شهادة زكاة"]);

/** One answer as the page prints it (the app's `projectAnswerText`): a boolean as نعم/لا, a list joined without a retired
 *  answer, a number with its unit. */
export function answerText(value: unknown, unit?: string): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "boolean") return value ? "نعم" : "لا";
  if (Array.isArray(value)) {
    const parts = value.filter((v): v is string => typeof v === "string" && !RETIRED_PROJECT_ANSWERS.has(v));
    return parts.length > 0 ? parts.join("، ") : "";
  }
  const text = String(value).trim();
  if (text === "") return "";
  return unit ? `${text} ${unit}` : text;
}

/** A Firestore request, as its page. */
export function detailFromRequest(r: AskedServiceModel): RequestDetailView {
  return {
    canonicalPath: `/requests/${requestSlugFor(r.date)}`,
    title: requestTitle(r),
    details: r.serviceDetails,
    place: locationLabel(r),
    city: given(r.location),
    budget: budgetLabel(r),
    postedAt: requestDate(r),
    status: r.status,
    isUrgent: r.isUrgent,
    applicationsCount: r.applicationsCount,
    views: r.views,
    trades: r.services,
    sitePhotos: r.images,
    inspirationPhotos: r.inspirationImages,
    brief: briefOf(specOf(r)?.key ?? null, r.contractScope, r.specs),
    readiness: requestCompleteness(r).readiness,
    writeKey: { customerPhone: r.customerPhone, date: r.date },
    customerName: given(r.customerName),
    quoteKey: null,
    poster: null,
    posterRating: null,
    posterReviews: null,
    budgetMin: r.budgetMin, budgetMax: r.budgetMax,
    face: {
      title: projectCardTitle(r.projectType, r.services), price: priceSentence(r.budgetMin, r.budgetMax),
      scope: scopeLabelOf(r.contractScope), district: null, picture: null, start: startOf(r.specs),
    },
  };
}

/**
 * A Postgres request (core's D2), as its page: with its trade labels, its city name and the
 * brief its catalogue reading built.
 *
 * Reads only what the page shows. Core's detail also carries the place ids, the project type
 * and contract scope (which the brief already renders) and the trade ids; none is copied.
 * The link is the SLUG, the id when a row has none.
 */
export function requestDetailFromCore(
  d: CoreDetail, names: { trades: string[]; city: string | null; district?: string | null },
): RequestDetailView {
  return {
    canonicalPath: `/requests/${encodeURIComponent(d.slug ?? d.id)}`,
    title: names.trades.length > 0 ? names.trades.join(" · ") : titleFromDetails(d.details),
    details: d.details,
    place: names.city ?? "مدينة غير محددة",
    city: names.city,
    budget: budgetOf(d.budgetMin, d.budgetMax),
    postedAt: dateOf(d.publishedAt),
    // The row's state through `shownStatus` — the four `request_shown` holds (0317), and never
    // a state the view must not: a page echoing the column raw would report whatever a widened
    // view let through (`mokawlon-47` pinned the constant this replaces for that reason). The
    // card reads it the same way (7a).
    status: shownStatus(d.status),
    isUrgent: d.isUrgent,
    applicationsCount: d.applicationsCount,
    views: d.views,
    trades: names.trades,
    sitePhotos: d.sitePhotos,
    inspirationPhotos: d.inspirationPhotos,
    brief: briefOf(d.projectTypeKey, d.contractScope, d.specs),
    // The app's readiness card (full_asked_service_page.dart `_readinessCard`, «2-yes»), scored on the D2 row its page
    // holds: the brief's answers, the site photos, the budget, the trades, the words, and the place where D2 sends one
    // (`siteLocation`: to the contractor with a live hire alone, so never on this page, which is read as nobody).
    readiness: requestCompleteness(askedServiceFromJson({
      serviceDetails: d.details, services: names.trades, budgetMin: d.budgetMin ?? 0, budgetMax: d.budgetMax ?? 0,
      images: d.sitePhotos, projectType: d.projectTypeKey ?? "", contractScope: d.contractScope ?? "", specs: d.specs,
      locationUrl: d.siteLocation?.url ?? "", lat: d.siteLocation?.lat ?? null, lng: d.siteLocation?.lng ?? null,
    })).readiness,
    writeKey: null,
    customerName: null,
    quoteKey: d.id,
    poster: d.posterFirstName || null,
    posterRating: { average: d.posterRating.average, count: d.posterRating.count },
    posterReviews: { items: posterReviewViews(d.posterReviews.items), nextCursor: d.posterReviews.nextCursor },
    budgetMin: d.budgetMin ?? 0, budgetMax: d.budgetMax ?? 0,
    face: {
      title: projectCardTitle(d.projectTypeKey, names.trades), price: priceSentence(d.budgetMin, d.budgetMax),
      scope: scopeLabelOf(d.contractScope), district: names.district ?? null, picture: d.posterImageUrl || null,
      start: startOf(d.specs),
    },
  };
}

/**
 * The page's meta description — what a search result prints under the title. The brief's first
 * 155 characters — public since 0316, so a search engine reads what every visitor reads; and when
 * there is no brief, a sentence that says only what the page shows a visitor.
 * The canonical beside it is the page's address, which since rev's H5-0a round is minted from the
 * trade and the city, never from the brief — before that, the address carried the brief's opening
 * words and this sentence was false.
 */
export function metaDescription(v: RequestDetailView): string {
  return v.details.slice(0, 155) ||
    (v.city
      ? `مشروع في ${v.city} يبحث صاحبه عن مقاول لتنفيذه.`
      : "مشروع يبحث صاحبه عن مقاول لتنفيذه.");
}

/**
 * `requestTitle`'s fallback: the first line of the brief, then the generic heading for a project
 * with no trades and no brief.
 */
function titleFromDetails(details: string): string {
  const first = details.split("\n")[0]?.trim() ?? "";
  if (!first) return "طلب مشروع";
  return first.length > 70 ? `${first.slice(0, 70)}…` : first;
}

/** `budgetLabel`'s rule over two numbers. */
function budgetOf(min: number | null, max: number | null): string | null {
  const fmt = (n: number) => n.toLocaleString("en-US");
  const lo = min !== null && min > 0 ? min : 0;
  const hi = max !== null && max > 0 ? max : 0;
  if (lo > 0 && hi > 0) return lo === hi ? `${fmt(lo)} ريال` : `${fmt(lo)} – ${fmt(hi)} ريال`;
  if (hi > 0) return `حتى ${fmt(hi)} ريال`;
  if (lo > 0) return `من ${fmt(lo)} ريال`;
  return null;
}

function dateOf(raw: string): Date | null {
  if (!raw) return null;
  const iso = raw.includes("T") ? raw : raw.replace(" ", "T");
  const zoned = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : `${iso}+03:00`;
  const d = new Date(zoned);
  return Number.isNaN(d.getTime()) ? null : d;
}
