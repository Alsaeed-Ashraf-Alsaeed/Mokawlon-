// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A project request as the board shows one (7a) — the requests twin of `propertyCard.ts`
 * and `listingCard.ts`, whose headers argue the shape.
 *
 * The card took the whole Firestore `AskedServiceModel`: the customer's PHONE as the
 * document's parent id, their name, the review note, the free-text location, the photos,
 * the maps link. Core's D1 (`backend/core/src/requests.ts`) has none of those — it is the
 * board's own view, and its header records which columns it refuses to publish and why.
 * So both databases map INTO this shape and nothing else reaches a card; the key list is
 * pinned, literally, in `request-card.test.ts`.
 *
 * ## What it deliberately does not carry
 *
 * Every way to reach or group the customer (`customerPhone`, `customerName`,
 * `customerImageUrl`, and on Postgres the `customerId` the view holds and D1 withholds),
 * the maps link, the photos themselves, the moderation state and the spec answers. A card
 * links to the page, which is where a contractor decides. One thing of the customer's it does
 * carry, on Postgres alone: their first name (0318), as `poster`.
 *
 * ## Two fields differ by database, and both are declared
 *
 * (A third, `details`, did until 0316: Postgres withheld the description from everyone but a
 * contractor and the project's own customer. It is public now, on both.)
 *
 *  - `readiness`: the board's «جاهز للتسعير» chip is computed from the whole document —
 *    the spec answers above all — which D1 does not publish. A Postgres card says `null`
 *    and shows no chip; the page (7b) is where completeness is spelled out either way.
 *  - `status`: a Postgres card says the state its row holds — `open` on the open board,
 *    and closed, under way or finished on the closed tab (0317) — through `shownStatus`,
 *    which prints none of the states the view must never hold. The Firestore board shows
 *    every state on its «الكل» tab.
 */
import {
  budgetLabel, locationLabel, requestDate, requestTitle, requestSlug, shownStatus,
  type AskedServiceModel, type AskedServiceStatus,
} from "./askedService";
import { requestCompleteness, type RequestReadiness } from "./completeness";
import type { RequestCard as CoreCard } from "../../../../backend/core/src/requests.ts";

export interface RequestCardView {
  /** The page's path, `/requests/<segment>`. Also the card's React key. */
  href: string;
  /** The chosen trades joined, or the first line of the details — `requestTitle`'s rule. */
  title: string;
  /** The customer's brief as typed — free text, the one field of theirs a card prints; `''` when blank. */
  details: string;
  /** The city as a person reads it, «مدينة غير محددة» when none is known. */
  place: string;
  /** The budget line, or `null` when the customer stated none. */
  budget: string | null;
  /** When it was posted; the card shows it relative. */
  postedAt: Date | null;
  status: AskedServiceStatus;
  isUrgent: boolean;
  applicationsCount: number;
  views: number;
  photoCount: number;
  /** The completeness bucket, or `null` where the board cannot compute one. */
  readiness: RequestReadiness | null;
  /**
   * The poster's first name on a Postgres row (0318; the owner, 29 September 2026), the one thing
   * of the customer it shows; `null` where there is none, and on a Firestore row, whose board is
   * the live site's and unchanged.
   */
  poster: string | null;
}

/** A Firestore request, as a card. */
export function cardFromRequest(r: AskedServiceModel): RequestCardView {
  return {
    href: `/requests/${requestSlug(r)}`,
    title: requestTitle(r),
    details: r.serviceDetails,
    place: locationLabel(r),
    budget: budgetLabel(r),
    postedAt: requestDate(r),
    status: r.status,
    isUrgent: r.isUrgent,
    applicationsCount: r.applicationsCount,
    views: r.views,
    photoCount: r.images.length,
    readiness: requestCompleteness(r).readiness,
    poster: null,
  };
}

/**
 * A Postgres request (core's D1), as a card: with its trade labels and its city name.
 *
 * Reads only what the card shows. Core's card also carries the place ids, the project type
 * and contract scope, and the slug; none is copied beyond what the link and the heading
 * need. The link is the SLUG, which the Postgres page (7b) resolves; the id when a row has
 * none.
 */
export function requestCardFromCore(
  c: CoreCard, names: { trades: string[]; city: string | null },
): RequestCardView {
  const firstLine = c.details.split("\n")[0]?.trim() ?? "";
  return {
    href: `/requests/${encodeURIComponent(c.slug ?? c.id)}`,
    // `requestTitle`'s rule, over the labels the catalogue gave: the trades, else the
    // first line of the brief, else the generic heading.
    title: names.trades.length > 0
      ? names.trades.join(" · ")
      : firstLine
        ? (firstLine.length > 70 ? `${firstLine.slice(0, 70)}…` : firstLine)
        : "طلب مشروع",
    details: c.details,
    place: names.city ?? "مدينة غير محددة",
    budget: budgetOf(c.budgetMin, c.budgetMax),
    postedAt: stampOf(c.publishedAt),
    // The row's state, as `shownStatus` lets one through: `open` on the open board, its own
    // on the closed tab (0317).
    status: shownStatus(c.status),
    isUrgent: c.isUrgent,
    applicationsCount: c.applicationsCount,
    views: c.views,
    photoCount: c.photoCount,
    readiness: null,
    poster: c.posterFirstName || null,
  };
}

/** `budgetLabel`'s rule over two numbers: a stated bound is a real statement. */
function budgetOf(min: number | null, max: number | null): string | null {
  const fmt = (n: number) => n.toLocaleString("en-US");
  const lo = min !== null && min > 0 ? min : 0;
  const hi = max !== null && max > 0 ? max : 0;
  if (lo > 0 && hi > 0) return lo === hi ? `${fmt(lo)} ريال` : `${fmt(lo)} – ${fmt(hi)} ريال`;
  if (hi > 0) return `حتى ${fmt(hi)} ريال`;
  if (lo > 0) return `من ${fmt(lo)} ريال`;
  return null;
}

function stampOf(iso: string): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}
