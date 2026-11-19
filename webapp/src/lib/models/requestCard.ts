// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A project request as the board shows one (7a) — the requests twin of `propertyCard.ts`
 * and `listingCard.ts`, whose headers argue the shape. Drawn as the app's `ProjectCard`
 * (`mobile-app/lib/ui/widgets/project_card.dart`): the owner's design B of 15 Nov 2026, as the
 * owner went on to shape it the same day (ae8844b0, c0df24c9, b53a11fa, 2a7b8054) — the price box
 * «من … / إلى … ريال», the project type as the title, «scope · city، district» under it, the
 * description beside the first site photo, the trades in grey, and ONE last line of counts with the
 * age and the save button at its end. No poster: the owner removed that row («projects card to
 * high»), so the card no longer carries the first name 0318 gave it.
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
 * links to the page, which is where a contractor decides. The project's FIRST site photo is the one
 * photo it carries (`cover`, b53a11fa), the original's address, sized by the card's image.
 *
 * ## Two fields differ by database, and both are declared
 *
 * (A third, `details`, did until 0316: Postgres withheld the description from everyone but a
 * contractor and the project's own customer. It is public now, on both.)
 *
 *  - `saveId`: the save button's key, the project's id on Postgres (the API's saved list holds
 *    ids, W-2u); `null` on a Firestore card, whose save is Firebase's and not extended.
 *  - `status`: a Postgres card says the state its row holds — `open` on the open board,
 *    and closed, under way or finished on the closed tab (0317) — through `shownStatus`,
 *    which prints none of the states the view must never hold. The Firestore board shows
 *    every state on its «الكل» tab.
 */
import {
  locationLabel, requestDate, requestSlug, shownStatus,
  type AskedServiceModel, type AskedServiceStatus,
} from "./askedService";
import { arabicCounted } from "./time";
import { PROJECT_SCOPES, PROJECT_SCOPE_LABEL, projectTypeSpec, type ProjectScope } from "@/lib/generated/projectSchema";
import type { RequestCard as CoreCard } from "../../../../backend/core/src/requests.ts";

/** One line of the price box: the word that says which bound it is (`''` for a single amount), and the amount. */
export interface PriceLine {
  word: string;
  figure: string;
}

export interface RequestCardView {
  /** The page's path, `/requests/<segment>`. Also the card's React key. */
  href: string;
  /** The project type's own name, else the trades joined, else «طلب مشروع» — `projectCardTitle`. */
  title: string;
  /** «توريد وتنفيذ · الرياض، الملقا» — `projectCardPlace`. */
  placeLine: string;
  /** The customer's brief as typed — free text, the one field of theirs a card prints; `''` when blank. */
  details: string;
  /** The price box's lines, or `null` when the customer stated no budget («بدون / ميزانية»). */
  price: PriceLine[] | null;
  /** The project's first site photo, or `null` when it has none. */
  cover: string | null;
  /** The trades' labels, in the customer's order: the grey chips. */
  trades: string[];
  /** When it was posted; the card shows it relative. */
  postedAt: Date | null;
  status: AskedServiceStatus;
  isUrgent: boolean;
  applicationsCount: number;
  views: number;
  photoCount: number;
  /** «البدء: خلال أسبوع», or `null` — `projectCardStart`. */
  start: string | null;
  /** The save button's key on Postgres (the project's id); `null` on a Firestore card. */
  saveId: string | null;
}

/** The app's `formatAmount` (plan_widgets.dart): whole riyals, thousands split by commas — «20,000». */
export function formatAmount(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/**
 * The price box (`projectCardPrice`; the owner, 15 Nov 2026: «add from to because i can't understand it»): «من 20,000»
 * over «إلى 40,000» for a range; «حتى 15,000» where only the most was stated; «من 80,000» where only the least; the one
 * amount, with no word, where both bounds are the same. «ريال» closes the last line. Null where no budget was stated.
 */
export function projectCardPrice(min: number | null, max: number | null): PriceLine[] | null {
  const lo = min !== null && min > 0 ? min : 0;
  const hi = max !== null && max > 0 ? max : 0;
  if (lo > 0 && hi > 0) {
    if (lo === hi) return [{ word: "", figure: formatAmount(hi) }];
    return [{ word: "من", figure: formatAmount(lo) }, { word: "إلى", figure: formatAmount(hi) }];
  }
  if (hi > 0) return [{ word: "حتى", figure: formatAmount(hi) }];
  if (lo > 0) return [{ word: "من", figure: formatAmount(lo) }];
  return null;
}

/** The price box's words as one line (`projectPriceSentence`): «من 20,000 إلى 40,000 ريال»; null with no budget. */
export function projectPriceSentence(min: number | null, max: number | null): string | null {
  const lines = projectCardPrice(min, max);
  if (!lines) return null;
  return `${lines.map((l) => (l.word ? `${l.word} ${l.figure}` : l.figure)).join(" ")} ريال`;
}

/** What the price box says where no budget was stated: grey, because an absent price must not shout. */
export const NO_BUDGET = { top: "بدون", bottom: "ميزانية" } as const;

/** What a contractor reads first on a card with no offers yet, while the project still takes them. */
export const FIRST_OFFER_INVITE = "كن أول من يقدّم";

/** How many offers, in Arabic number forms (`offersCountLabel`): «عرض واحد», «عرضان», «3 عروض», «11 عرضًا». */
export function offersCountLabel(n: number): string {
  return arabicCounted(n, ["عرض واحد", "عرضان", "عروض", "عرضًا"]);
}

/** A count of pictures (`photoCountLabel`): «صورة واحدة», «صورتان», «N صور» for three to ten, «N صورة» above. */
export function photoCountLabel(n: number): string {
  if (n === 1) return "صورة واحدة";
  if (n === 2) return "صورتان";
  if (n >= 3 && n <= 10) return `${n} صور`;
  return `${n} صورة`;
}

/** «موعد البدء» for the counts line (`projectCardStart`): null where none, and for «غير محدد», which says nothing. */
export function projectCardStart(startWindow: string | null | undefined): string | null {
  const start = (startWindow ?? "").trim();
  if (!start || start === "غير محدد") return null;
  return `البدء: ${start}`;
}

/** The title (`projectCardTitle`): the project type's own name where the catalogue knows it; else the trades it was
 *  filed under, else «طلب مشروع» (`publicHeading`). Never the poster's name, and never the brief's first line. */
export function projectCardTitle(projectType: string | null | undefined, trades: string[]): string {
  const spec = projectTypeSpec(projectType ?? "");
  if (spec) return spec.label;
  return trades.length > 0 ? trades.join(" · ") : "طلب مشروع";
}

/** The line under the title (`projectCardPlace`): the scope only when this build knows it (an unknown one would be a
 *  guess printed as a fact), then the city, then the district where the row names one. */
export function projectCardPlace(scope: string | null | undefined, city: string, district: string | null | undefined): string {
  const raw = (scope ?? "").trim();
  const label = (PROJECT_SCOPES as string[]).includes(raw) ? PROJECT_SCOPE_LABEL[raw as ProjectScope] : "";
  const d = (district ?? "").trim();
  const place = d ? `${city}، ${d}` : city;
  return label ? `${label} · ${place}` : place;
}

/** Open for ninety days or more (`_isStale`): «طلب قديم», «check before you quote». Only on an open project. */
export function isStaleProject(open: boolean, postedAt: Date | null, now = new Date()): boolean {
  if (!open || !postedAt) return false;
  return Math.floor((now.getTime() - postedAt.getTime()) / 86_400_000) >= 90;
}

/** A Firestore request, as a card. */
export function cardFromRequest(r: AskedServiceModel): RequestCardView {
  const start = r.specs?.startWindow;
  return {
    href: `/requests/${requestSlug(r)}`,
    title: projectCardTitle(r.projectType, r.services),
    placeLine: projectCardPlace(r.contractScope, locationLabel(r), null),
    details: r.serviceDetails,
    price: projectCardPrice(r.budgetMin, r.budgetMax),
    cover: r.images[0] ?? null,
    trades: r.services,
    postedAt: requestDate(r),
    status: r.status,
    isUrgent: r.isUrgent,
    applicationsCount: r.applicationsCount,
    views: r.views,
    photoCount: r.images.length,
    start: projectCardStart(typeof start === "string" ? start : null),
    saveId: null,
  };
}

/**
 * A Postgres request (core's D1), as a card: with its trade labels, its city and its district.
 *
 * Reads only what the card shows. Core's card also carries the place ids and the slug; none is copied beyond what the
 * link, the title and the place line need. The link is the SLUG, which the Postgres page (7b) resolves; the id when a
 * row has none. The poster's first name and picture are core's still, and the card draws neither (2a7b8054).
 */
export function requestCardFromCore(
  c: CoreCard, names: { trades: string[]; city: string | null; district?: string | null },
): RequestCardView {
  return {
    href: `/requests/${encodeURIComponent(c.slug ?? c.id)}`,
    title: projectCardTitle(c.projectTypeKey, names.trades),
    placeLine: projectCardPlace(c.contractScope, names.city ?? "مدينة غير محددة", names.district ?? null),
    details: c.details,
    price: projectCardPrice(c.budgetMin, c.budgetMax),
    cover: c.coverPhoto || null,
    trades: names.trades,
    postedAt: stampOf(c.publishedAt),
    // The row's state, as `shownStatus` lets one through: `open` on the open board, its own
    // on the closed tab (0317).
    status: shownStatus(c.status),
    isUrgent: c.isUrgent,
    applicationsCount: c.applicationsCount,
    views: c.views,
    photoCount: c.photoCount,
    start: projectCardStart(c.startWindow),
    saveId: c.id,
  };
}

function stampOf(iso: string): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}
