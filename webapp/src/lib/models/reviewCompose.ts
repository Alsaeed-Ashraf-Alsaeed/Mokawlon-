// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The review form in the app's words and by the app's rules (review_widgets.dart's `ReviewComposerSheet`, and
 * each_worker_page.dart's toast once it lands): no stars chosen until the reviewer picks them, each named as it is
 * picked; four optional criteria; the text optional; the declaration required. The parity sweep of 9 Nov found the
 * site's form with five stars already chosen, no criteria and no declaration.
 */

/** rate__model.dart's `ReviewCriterion.ofContractor`: what a customer scores a contractor on, in the box «قيّم هذا المقاول», by the
 *  names F1 and Firestore's documents take, with the app's labels. */
export const CONTRACTOR_CRITERIA = [
  { key: "workmanship", label: "جودة التنفيذ" },
  { key: "punctuality", label: "الالتزام بالمواعيد" },
  { key: "cleanliness", label: "نظافة الموقع" },
  { key: "priceAccuracy", label: "مطابقة السعر للعرض" },
] as const;

/** `ReviewCriterion.ofCustomer` (0505; the owner, 22 Nov 2026, «14-fix it»): what a contractor scores the customer he worked for on,
 *  in the box «قيّم العميل», by the names F4 takes. The server takes each side's four from that side alone. */
export const CUSTOMER_CRITERIA = [
  { key: "requirementsClarity", label: "وضوح المتطلبات" },
  { key: "paymentCommitment", label: "الالتزام بالدفعات" },
  { key: "responsiveness", label: "سرعة التجاوب" },
  { key: "agreementCommitment", label: "الالتزام بالاتفاق" },
] as const;

/** `ReviewCriterion.values`: all eight, the contractor's four then the customer's four, as the database's `review_criterion` lists
 *  them (0015, then 0505). A rating READ BACK draws whichever it carries; a box offers its own side's four. */
export const REVIEW_CRITERIA = [...CONTRACTOR_CRITERIA, ...CUSTOMER_CRITERIA] as const;

export type ReviewCriterion = (typeof REVIEW_CRITERIA)[number]["key"];

/** The criteria the reviewer scored, one to five each; one tapped again is cleared, as the app's are. Whichever side's four the box asks. */
export type ReviewCriteria = Partial<Record<ReviewCriterion, number>>;

export const REVIEW_COPY = {
  lede: "تقييمك يساعد غيرك على اختيار المقاول المناسب",
  criteria: "تقييم تفصيلي (اختياري)",
  bodyLabel: "اكتب تجربتك (اختياري)",
  bodyHint: "ما الذي نفّذه لك؟ كيف كان الالتزام بالوقت والسعر؟",
  sworn: "أقر بأن هذا التقييم يعبّر عن تجربة حقيقية، وأتحمل مسؤوليته كاملة.",
  send: "أرسل التقييم",
  done: "شكرًا على تقييمك",
  noStars: "اختر عدد النجوم أولًا",
  notSworn: "برجاء الموافقة على الإقرار",
} as const;

/** review_widgets.dart's `kRateCustomerTitle` and `kRateContractorTitle`: the button of each side's box wherever a project's rating
 *  opens (the hired quote's card, the chat's rating card, the finished payment plan's card; the owner, 23 Nov 2026: «projetc rating
 *  anywhere should be the same with the four criteria»). «قيّم المقاول» is the customer's, who scores the contractor's four;
 *  «قيّم العميل» the contractor's, who scores the customer's. */
export const RATE_CUSTOMER_TITLE = "قيّم العميل";
export const RATE_CONTRACTOR_TITLE = "قيّم المقاول";

/** review_widgets.dart's `kRateCustomerPurpose` (the owner, 24 Nov 2026, fix 14): the line under the title of the contractor's box. The
 *  customer's box says `REVIEW_COPY.lede` (`kRateContractorPurpose`) in the same place: one line each, for the side rated. */
export const RATE_CUSTOMER_PURPOSE = "تقييمك يساعد المقاولين الآخرين على معرفة العميل";

/**
 * The contractor's box's title, `rateCustomerBoxTitle` in the app: «قيّم <the customer's name>», or `RATE_CUSTOMER_TITLE` when the name is
 * not known. The customer's box names the contractor the same way («قيّم <name>»). The name is the one the door already holds (the
 * chat's other side, the project's poster's first name): nothing is read for it.
 */
export function rateCustomerBoxTitle(customerName: string | null | undefined): string {
  const name = (customerName ?? "").trim();
  return name === "" ? RATE_CUSTOMER_TITLE : `قيّم ${name}`;
}

/** The contractor's box («قيّم العميل») in the app's words: `kRateCustomerHint` over the words' field, and `kRateCustomerNote` — what
 *  a sent rating is — above the confirmation. */
export const RATING_HINT_FOR_CONTRACTOR = "كيف كان التواصل والالتزام بالدفعات؟";
export const RATING_FINAL = "يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.";

/** `labelForScore`: what a whole-star score is called, so the number means something as it is chosen. */
export function scoreLabel(score: number): string {
  if (score >= 5) return "ممتاز";
  if (score >= 4) return "جيد جدًا";
  if (score >= 3) return "جيد";
  if (score >= 2) return "مقبول";
  if (score >= 1) return "سيئ";
  return "";
}

/** The sheet's `_submit`, in its order: the stars first, then the declaration, then the length. Null when it may go. */
export function reviewRefusal(rate: number, sworn: boolean, body: string, max: number): string | null {
  if (rate < 1) return REVIEW_COPY.noStars;
  if (!sworn) return REVIEW_COPY.notSworn;
  // In code points, as the app counts (codePointCount over the trimmed words) and the server caps: an emoji is one.
  if (Array.from(body.trim()).length > max) return `التقييم أطول من ${max} حرف`;
  return null;
}

/** What the box did, as far as its red line above the button cares. */
export type BoxEvent = { kind: "send"; refused: string | null } | { kind: "stars" } | { kind: "pledge" };

/** The line inside the box saying why a tap sent nothing (review_widgets.dart's `_hint`, 47b71445: it was a snack painted under
 *  the sheet): a send sets it to its refusal (none when it may go), and it is gone once the star or the pledge is given. Nothing
 *  else moves it: a review too long keeps saying so while its words are cut, until the next send. */
export function hintAfter(event: BoxEvent): string | null {
  return event.kind === "send" ? event.refused : null;
}

/** A criterion tapped: scored, or cleared when the star already chosen is tapped again. */
export function pickCriterion(now: ReviewCriteria, key: ReviewCriterion, score: number): ReviewCriteria {
  const next = { ...now };
  if (next[key] === score) delete next[key];
  else next[key] = score;
  return next;
}
