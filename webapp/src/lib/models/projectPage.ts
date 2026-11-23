// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
 * a customer whose project has no site photo; and to a contractor the bar at the screen's foot (`barWords`).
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
  /** Under the publisher's name where the block opens their profile (an API row: `opens`). */
  publisherOpens: "صاحب المشروع · عرض الملف",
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
  /** The question's other answer, beside the red «حذف». */
  deleteCancel: "إلغاء",
  deleteFailed: "تعذر حذف الطلب، حاول مرة أخرى",
} as const;

/** The contractor's bar at the screen's foot (`_quoteBarView`): the words the bar draws itself. Its doors' words, and how
 *  a filed quote stands, are the offer form's (`BAR` and `quoteStanding`, components/quote/myQuoteStanding.ts). */
export const QUOTE_BAR = {
  budget: "الميزانية",
  lockedDone: "اكتمل هذا المشروع ولم يعد يستقبل عروضًا",
  locked: "لم يعد هذا الطلب يستقبل عروضًا",
} as const;

/** The job a project is shown under where its customer is not (asked_service_model.dart `publicHeading`): the trades it
 *  was filed under, else «طلب مشروع». */
export const publicHeading = (trades: readonly string[]): string => (trades.length > 0 ? trades.join(" · ") : "طلب مشروع");

/** What heads the publisher's block on the project's page (`heading`): the poster's first name where the row carries one
 *  (0318), else the job itself — never the project type's name, which is the page's title. */
export const publisherHeading = (poster: string | null | undefined, trades: readonly string[]): string =>
  poster ? poster : publicHeading(trades);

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

/**
 * «موعد البدء» as the customer chose it: the board row's, else the project's own answer (a project's own read carries it in
 * its specs); none where neither says one, and for «غير محدد», which says nothing (the app's `projectStartWindow`,
 * project_card.dart: `s.startWindow.isNotEmpty ? s.startWindow : s.specs['startWindow']`). The project page's line and the
 * offer sheet read it here. `board` is core's card `startWindow` (a catalogue choice and nothing else); a page that holds
 * only the project's own read passes none.
 */
export function startOf(specs: Record<string, unknown> | null | undefined, board?: string | null): string | null {
  const raw = typeof board === "string" && board !== "" ? board : specs?.startWindow;
  const start = typeof raw === "string" ? raw.trim() : "";
  return start === "" || start === "غير محدد" ? null : start;
}

/** The reference strip's heading (SitePhotoStrip): one photo by its own word, more with their count. */
export const referenceTitle = (n: number): string =>
  (n === 1 ? PROJECT_PAGE.referenceOne : `${PROJECT_PAGE.referenceMany} (${n})`);

/** Which photo of how many, «2 / 5». */
export const photoCount = (at: number, n: number): string => `${at + 1} / ${n}`;

/**
 * What the offer form's one D12 read found, as it tells the bar (components/project/barStanding.ts): a quote filed, a
 * read that failed, or neither — which is also what the bar holds before the form has said anything, and for a visitor
 * nobody has signed in as.
 */
export type BarStanding = "none" | "mine" | "failed";

export type BarWords = { kind: "budget"; price: string | null } | { kind: "locked"; line: string } | null;

/**
 * The words the bar writes beside the offer form (the app's `_quoteBarView`): none while the form draws the quote's
 * standing or its read's failure; else, on a project that takes offers, «الميزانية» and the price in words («بدون
 * ميزانية» where none was stated), beside «تقديم عرض سعر»; else the lock line, and no door. While the read is under way
 * the project's own words stand, and the form draws its wait where its door will be.
 */
export function barWords(standing: BarStanding, project: { open: boolean; completed: boolean; price: string | null }): BarWords {
  if (standing !== "none") return null;
  if (project.open) return { kind: "budget", price: project.price };
  return { kind: "locked", line: project.completed ? QUOTE_BAR.lockedDone : QUOTE_BAR.locked };
}
