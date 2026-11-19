// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A project's own page in design F (the owner, 16 Nov 2026, first-hand: «F», of six rendered designs), for its customer
 * (`/me/requests/[date]`) and for everybody else (`/requests/[slug]`): the app's FullAskedServicePage
 * (full_asked_service_page.dart) and the card helpers it borrows (project_card.dart). Every word is the app's, held to
 * its Dart line by projectPage.test.ts; the rules are the app's, each with its own test.
 *
 * The order the two pages draw, as the app draws it: the photos at the top, the words written on them (the urgency, the
 * status, which photo of how many, the title, the contract and the place, the price); the publisher right under them;
 * the customer's door to the offers; «وصف المشروع», then «مواصفات المشروع»; the reference photos; «أضف صور الموقع» to
 * a customer whose project has no site photo; and to a contractor the bar at the screen's foot (`quoteBarState`).
 */
import { arabicCounted } from "./time";
import { PROJECT_SCOPE_LABEL, type ProjectScope } from "@/lib/generated/projectSchema";

/** The page's words, the app's word for word. */
export const PROJECT_PAGE = {
  urgent: "عاجل",
  /** The chip on the top when it shows the reference photos, not the site's (`_heroIsReference`). */
  reference: "صور مرجعية",
  noBudget: "بدون ميزانية",
  publisher: "صاحب المشروع",
  description: "وصف المشروع",
  specs: "مواصفات المشروع",
  referenceOne: "صورة مرجعية — الشكل المطلوب",
  referenceMany: "صور مرجعية — الشكل المطلوب",
  referenceHint: "أعمال منفذة اختارها العميل كمرجع لما يريده",
  addPhotosTitle: "أضف صور الموقع",
  addPhotosBody: "المقاول الذي يرى الموقع يعطيك سعرًا، والذي لا يراه يكتب «السعر بعد المعاينة».",
  addPhotosButton: "أضف صورًا",
  /** What the count says on a project with no offer yet while it still takes them (`kFirstOfferInvite`). */
  firstOffer: "كن أول من يقدّم",
  ownBanner: "مشروعك",
  cancelledBanner: "تم إلغاء هذا المشروع",
  edit: "تعديل",
  delete: "حذف",
  deleteTitle: "حذف المشروع",
  deleteBody: "هل تريد حذف هذا المشروع؟ لا يمكن التراجع عن ذلك.",
  deleteFailed: "تعذر حذف الطلب، حاول مرة أخرى",
} as const;

/** The contractor's bar at the screen's foot (`_quoteBarView`). */
export const QUOTE_BAR = {
  budget: "الميزانية",
  apply: "تقديم عرض سعر",
  mine: "تفاصيل عرضك",
  lockedDone: "اكتمل هذا المشروع ولم يعد يستقبل عروضًا",
  locked: "لم يعد هذا الطلب يستقبل عروضًا",
} as const;

/** «البدء: خلال أسبوع». */
export const startLine = (start: string): string => `البدء: ${start}`;

/** How many offers, in Arabic number forms (the app's `offersCountLabel`): «عرض واحد», «عرضان», «3 عروض», «11 عرضًا». */
export const offersCountLabel = (n: number): string => arabicCounted(n, ["عرض واحد", "عرضان", "عروض", "عرضًا"]);

/** The count under the publisher: «كن أول من يقدّم» on a project with none that still takes them, else the count. */
export const offersMeta = (count: number, open: boolean): string =>
  count === 0 && open ? PROJECT_PAGE.firstOffer : offersCountLabel(count);

const amount = (n: number): string => Math.round(n).toLocaleString("en-US");

/**
 * The price as one line of words (the app's `projectPriceSentence`, over `projectCardPrice`): «من 20,000 إلى 40,000
 * ريال» for a range, «حتى 15,000 ريال» where only the most was stated, «من 80,000 ريال» where only the least, the one
 * amount where both bounds are the same; null where no budget was stated («بدون ميزانية», in grey).
 */
export function priceSentence(min: number | null | undefined, max: number | null | undefined): string | null {
  const lo = typeof min === "number" && min > 0 ? min : 0;
  const hi = typeof max === "number" && max > 0 ? max : 0;
  if (lo > 0 && hi > 0) return lo === hi ? `${amount(hi)} ريال` : `من ${amount(lo)} إلى ${amount(hi)} ريال`;
  if (hi > 0) return `حتى ${amount(hi)} ريال`;
  if (lo > 0) return `من ${amount(lo)} ريال`;
  return null;
}

/** The contract's name only where the row names one this build knows (the app's `projectCardPlace`): a guess printed
 *  as a fact is worse than none, so an unknown value is no scope, never the widest. */
export function scopeLabelOf(raw: string | null | undefined): string | null {
  const key = (raw ?? "").trim();
  return Object.hasOwn(PROJECT_SCOPE_LABEL, key) ? PROJECT_SCOPE_LABEL[key as ProjectScope] : null;
}

/** The line under the title: what the contract covers, then where — «توريد وتنفيذ · الرياض، الملقا». */
export function placeLine(scope: string | null, city: string, district: string | null | undefined): string {
  const place = district ? `${city}، ${district}` : city;
  return scope ? `${scope} · ${place}` : place;
}

/**
 * The photos the top shows (`_heroPhotos`): the site's own, else the customer's reference photos (the owner, 18 Nov
 * 2026: «it should contain the images and if there are not images to be green»); `reference` when it shows those.
 */
export function heroPhotos(site: readonly string[], inspiration: readonly string[]): { photos: string[]; reference: boolean } {
  if (site.length > 0) return { photos: [...site], reference: false };
  return { photos: [...inspiration], reference: inspiration.length > 0 };
}

/** «موعد البدء», the project's own answer; none for «غير محدد», which says nothing (`_start`). */
export function startOf(specs: Record<string, unknown> | null | undefined): string | null {
  const raw = specs?.startWindow;
  const start = typeof raw === "string" ? raw.trim() : "";
  return start === "" || start === "غير محدد" ? null : start;
}

/** The reference strip's heading (SitePhotoStrip): one photo by its own word, more with their count. */
export const referenceTitle = (n: number): string =>
  (n === 1 ? PROJECT_PAGE.referenceOne : `${PROJECT_PAGE.referenceMany} (${n})`);

/** Which photo of how many, «2 / 5». */
export const photoCount = (at: number, n: number): string => `${at + 1} / ${n}`;

/** How a contractor's own quote stands (the app's `myQuoteStatus`): a tone as well as a sentence. */
export type QuoteTone = "approved" | "withdrawn" | "notPicked" | "rejected" | "pending";

export function myQuoteStatus(q: { status: string; lostToHire: boolean }): { tone: QuoteTone; label: string } {
  if (q.status === "approved") return { tone: "approved", label: "تم قبول عرضك" };
  if (q.status === "withdrawn") return { tone: "withdrawn", label: "سحبت هذا العرض" };
  // A quote a hire of another turned out (0479's lostToHire): grey, not the red of one refused on its own.
  if (q.status === "rejected" && q.lostToHire) return { tone: "notPicked", label: "لم يتم اختيار عرضك" };
  if (q.status === "rejected") return { tone: "rejected", label: "لم يتم قبول عرضك" };
  return { tone: "pending", label: "عرضك قيد المراجعة" };
}

/** The contractor's own quote as the bar reads it from D12. */
export interface BarQuote { status: string; lostToHire: boolean; price: number }

export type BarState =
  | { kind: "mine"; tone: QuoteTone; label: string; price: number }
  | { kind: "apply" }
  | { kind: "locked"; line: string };

/**
 * What the bar says (the app's `_quoteBarView` over the section's `_barDoor`): a quote filed — how it stands, its price
 * and «تفاصيل عرضك»; else, on a project that takes offers, the budget and «تقديم عرض سعر»; else the lock line.
 */
export function quoteBarState(mine: BarQuote | null, project: { open: boolean; completed: boolean }): BarState {
  if (mine) return { kind: "mine", ...myQuoteStatus(mine), price: mine.price };
  if (project.open) return { kind: "apply" };
  return { kind: "locked", line: project.completed ? QUOTE_BAR.lockedDone : QUOTE_BAR.locked };
}

/** «تفاصيل عرضك»: «عرضي على هذا المشروع», the contractor's quote on its own page, by the project's id. */
export const myQuoteHref = (projectId: string): string => `/me/offers/${encodeURIComponent(projectId)}`;
