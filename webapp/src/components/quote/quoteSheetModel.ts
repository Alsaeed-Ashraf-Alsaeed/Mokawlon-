// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * The contractor's offer sheet («تقديم عرض سعر» / «تعديل عرضك») as rules, with no React in them: the app's
 * `mobile-app/lib/ui/widgets/quotes/quote_form.dart` at 945127ae0, 4c4af9409 and 1e18f6ba2 (QuoteSheetValues,
 * quoteSheetProblem, stagesByEnd, the sheet's moves) and the send of applications_section.dart's `_openApplySheet`, field
 * for field and sentence for sentence (the owner, 20-21 Nov 2026: «the user has three choices for the price … first
 * section is money second section is the perid … then the miles stones … last section is the messgae»).
 *
 * Sections, in order: «السعر» (one choice at the top, «سعر إجمالي» or «سعر بالبنود», and the contractor's own lines),
 * «مدة التنفيذ» (a start and an end day), «المراحل (اختياري)» (a name, a price and an end day each), «الضمان (اختياري)»,
 * «رسالتك للعميل». Gone: «شروط السعر», «طريقة العرض», the four fixed cost fields, the days field, a milestone's
 * description and days. The sheet (QuoteSheet.tsx) draws these and calls them; a test holds every word here to the Dart.
 */
import type { QuoteDraft } from "@/lib/api/quotes";
import { keepDigits } from "@/lib/digits";
import { groupDigits } from "@/lib/models/boardFilters";
import { riyals } from "@/lib/models/offerBreakdown";
import { formatRiyals } from "@/lib/models/priceTalk";
import { nextStageId } from "@/lib/stageIds";
import {
  MAX_PRICE_LINES,
  MAX_PROPOSED_STAGES,
  MAX_QUOTE_DURATION_DAYS,
  MAX_QUOTE_PRICE,
  codePoints,
  hasPeriod as offerHasPeriod,
  shownPriceLines,
  type Application,
  type ProposedStage,
  type QuotePriceLine,
  type QuotePriceMode,
} from "@/lib/models/application";
import { quoteDay, quoteDayLabel, quoteDayPlus, quoteDaysLabel, quotePeriodDays } from "@/lib/models/quoteTerms";
import { cutToCodePoints } from "@/lib/models/projectMilestones";

/** How long the ✓ and «تم إرسال عرضك» stay on the sheet before it closes (`kQuoteSentHold`, 1.3 s). */
export const QUOTE_SENT_HOLD_MS = 1300;
/** The message: at least ten characters (the check), at most 500 CODE POINTS (its field's maxLength, and D13's `message`: Ajv counts
 *  code points, and since 0512 the door's own limit is 500, it was 1000). Not UTF-16 units, which the browser's own `maxLength` counts. */
export const MIN_QUOTE_MESSAGE = 10;
export const MAX_QUOTE_MESSAGE = 500;

/**
 * The message box's text after a change, held to D13's limit in the unit the door counts, CODE POINTS (`codePoints`), and cut between
 * characters as a reader sees them, never inside one (`cutToCodePoints`: the app's `cutTextToCodePoints`). The textarea's own
 * `maxLength` counted UTF-16 units: an emoji is two of them, so a message of 300 stopped at 250 while the counter under it read
 * 250 / 500. The app's field counts what a reader sees as one letter, a letter with its marks one: a message of 500 of those may be
 * more than 500 code points, which the door refuses (400); the site holds to the door's number, so what it lets through is accepted.
 *
 * A box already AT or OVER the limit takes nothing more: a change that makes the text longer, a letter in the middle, one at either
 * end or a paste, returns the text as it was (the app's `maxLength` formatter keeps the old value; cutting the new text instead kept
 * the typed letter and dropped the message's last one). A change that does not make it longer is let through whole: an older offer's
 * message may hold what the column keeps (1000), and a delete or a replacement there must not cut what the contractor wrote (the
 * counter under the box shows the excess, in the error red). Under the limit, a change that grows past it is cut at it, as the app's
 * `truncate` cuts.
 */
export function quoteMessageTyped(before: string, typed: string): string {
  const had = codePoints(before);
  if (had >= MAX_QUOTE_MESSAGE && codePoints(typed) > had) return before;
  return cutToCodePoints(typed, Math.max(MAX_QUOTE_MESSAGE, had));
}

/**
 * Where the caret goes when the box did not take the change as typed, in the DOM's own offsets (UTF-16 units), or null when it took
 * it whole (the browser's caret is the right one) or none is known. A change the box REFUSED (`kept` is the text as it was) puts the
 * caret back where it was before the keystroke or the paste: the offset it landed on, less what was added (the app's formatter
 * returns the old value, and its selection with it). A paste CUT at the limit keeps the caret where it landed, or at the cut if that
 * is past it (the app's `truncate`). React sets the textarea back to the drawn text, which throws the caret to the end; `holdCaret`
 * puts it back.
 */
export function quoteCaretKept(before: string, typed: string, kept: string, caret: number | null | undefined): number | null {
  if (typeof caret !== "number" || kept === typed) return null;
  const at = kept === before ? caret - (typed.length - before.length) : caret;
  return Math.max(0, Math.min(at, kept.length));
}

/** What `holdCaret` needs of a textarea. */
export interface CaretBox {
  value: string;
  setSelectionRange(start: number, end: number): void;
  ownerDocument?: { activeElement: unknown } | null;
}

/**
 * Puts the caret of `box` at `at` once the page has drawn `value` in it: after the event's own updates, when React has set the
 * textarea back (which moves the caret to its end), in a microtask; if the text is not `value` yet, at the next frame, once. A box
 * that is no longer the focused one, or whose text is something else by then, is left alone.
 */
export function holdCaret(box: CaretBox, value: string, at: number): void {
  const put = (): boolean => {
    if (box.value !== value) return false;
    if (box.ownerDocument && box.ownerDocument.activeElement !== box) return true;
    box.setSelectionRange(at, at);
    return true;
  };
  queueMicrotask(() => {
    if (!put() && typeof requestAnimationFrame === "function") requestAnimationFrame(put);
  });
}

/** Whether the message is over the limit, strictly (the app's field: `characters.length > maxLength`): its count is drawn in the error red. */
export const quoteMessageTooLong = (message: string): boolean => codePoints(message) > MAX_QUOTE_MESSAGE;

/** A milestone's name, at most (`ProposedStage.maxTitleLength`). */
export const MAX_STAGE_TITLE = 120;
/** An amount field's digits, at most (`GroupedDigitsFormatter(9)`). */
export const AMOUNT_DIGITS = 9;
/** How long after the last change the draft is kept (`kQuoteDraftSaveAfter`), and for how long (`kQuoteDraftKeptFor`). */
export const QUOTE_DRAFT_SAVE_AFTER_MS = 600;
export const QUOTE_DRAFT_KEPT_FOR_MS = 7 * 24 * 3600 * 1000;

/** The names a line can be added by with one tap (`kQuickLineNames`), and the two rows a new offer opens with
 *  (`kFirstLineNames`): NAMES, not hints, editable and removable. */
export const QUICK_LINE_NAMES = ["المصنعية", "المواد", "المعدات", "النقل", "التصاريح"] as const;
export const FIRST_LINE_NAMES = ["المصنعية", "المواد"] as const;

/** Every word the sheet says, as quote_form.dart and applications_section.dart say it. */
export const SHEET = {
  titleNew: "تقديم عرض سعر",
  titleEdit: "تعديل عرضك",
  close: "إغلاق",
  intro: "العروض التي تحمل سعرًا ومدة تصل للعميل مرتبة وقابلة للمقارنة.",
  priceSection: "السعر",
  totalMode: "سعر إجمالي",
  partsMode: "سعر بالبنود",
  totalLabel: "السعر الإجمالي",
  priceHint: "اتركه فارغًا إذا كان السعر بعد المعاينة",
  partsCaption: "يُحسب تلقائيًا من مجموع البنود",
  partsLines: "البنود",
  totalLines: "تفصيل السعر (اختياري)",
  addLine: "أضف بندًا",
  lineLabelHint: "اسم البند",
  lineAmountHint: "المبلغ",
  removeLine: "حذف البند",
  periodSection: "مدة التنفيذ",
  startsOn: "تاريخ البدء",
  endsOn: "تاريخ الانتهاء",
  clearPeriod: "مسح",
  periodHint: "اتركها فارغة إذا كانت المدة بعد المعاينة",
  stagesSection: "المراحل (اختياري)",
  stagesEqual: "مجموع أسعار المراحل يجب أن يساوي السعر الإجمالي",
  stagesLater: "يمكنك ترك المراحل الآن وإضافتها بعد قبول العرض من المحادثة",
  stagesMore: "يمكنك إضافة المزيد بعد قبول العرض من المحادثة",
  addStage: "أضف مرحلة",
  stagesWait: "حدد السعر والمدة أولًا لتقسيمهما على مراحل",
  stageTitleHint: "اسم المرحلة",
  stageAmountHint: "السعر",
  removeStage: "حذف المرحلة",
  stageEndHelp: "تاريخ انتهاء المرحلة",
  stageOutside: "تاريخ الانتهاء خارج مدة التنفيذ",
  warrantySection: "الضمان (اختياري)",
  warrantyHint: "مثال: سنتان على العزل، وسنة على السباكة",
  messageSection: "رسالتك للعميل",
  messageHint: "خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر وما لا يشمله",
  afterVisit: "السعر بعد المعاينة",
  riyal: "ريال",
  pickerCancel: "إلغاء",
  pickerDone: "تم",
  draftRestored: "استعدنا مسودة عرضك غير المرسل",
  draftDiscard: "تجاهل",
  send: "إرسال العرض",
  sent: "تم إرسال عرضك",
  /** The page's line once the sheet closed on a completed write (the app's SnackBar). */
  told: "تم إرسال عرضك للعميل",
  /** A write that failed with no sentence of its own (the sheet's catch-all). */
  failed: "تعذر إرسال عرضك، حاول مرة أخرى",
  /** While a price round waits (`_openApplySheet`'s lockLine): the contractor's turn, or the customer's. */
  lockMine: "ردّ على السعر المقترح أولًا من «مسار عرضك»",
  lockTheirs: "بانتظار رد العميل على سعرك",
} as const;

/** The lines the sheet builds round a number or a day, each the Dart's interpolation. */
export const sheetLine = {
  linesSum: (sum: number) => `مجموع البنود ${formatRiyals(sum)}`,
  budget: (sentence: string) => `ميزانية العميل: ${sentence}`,
  askedStart: (asked: string) => `موعد البدء الذي طلبه العميل: ${asked}`,
  periodDays: (days: number) => `المدة: ${quoteDaysLabel(days)}`,
  wasDays: (days: number) => `كانت المدة في عرضك ${quoteDaysLabel(days)}`,
  startedOn: (day: string, today: string) => `بدأت المدة في ${quoteDayLabel(day, today)}`,
  stagesSum: (sum: number, price: number) => `مجموع المراحل ${riyals(sum)} من ${riyals(price)} · المتبقي ${formatRiyals(price - sum)}`,
  stageFromTo: (from: string, to: string, today: string) => `من ${quoteDayLabel(from, today)} إلى ${quoteDayLabel(to, today)}`,
  stageWas: (days: number) => `كانت ${quoteDaysLabel(days)} · اختر تاريخ الانتهاء`,
};

/** The sheet's values as one snapshot: what it opens on, and what it sends (`QuoteSheetValues`). */
export interface QuoteSheetValues {
  message: string;
  /** The typed total, «سعر إجمالي»'s; 0 when it is left for after the visit. */
  total: number;
  mode: QuotePriceMode;
  /** Every row as typed, an unpriced one included. */
  lines: QuotePriceLine[];
  startsOn: string;
  endsOn: string;
  /** In end-date order, an undated one (an older offer's) last. */
  stages: ProposedStage[];
  warranty: string;
}

/** The lines that go: the rows with an amount, their names trimmed (`pricedLines`). */
export const pricedLines = (v: QuoteSheetValues): QuotePriceLine[] =>
  v.lines.filter((l) => l.amount > 0).map((l) => ({ label: l.label.trim(), amount: l.amount }));
export const linesTotal = (v: QuoteSheetValues): number => pricedLines(v).reduce((n, l) => n + l.amount, 0);
/** The price that is sent: «سعر بالبنود» is its lines added up; «سعر إجمالي» is what was typed. */
export const priceOf = (v: QuoteSheetValues): number => (v.mode === "parts" ? linesTotal(v) : v.total);
export const hasPeriod = (v: Pick<QuoteSheetValues, "startsOn" | "endsOn">): boolean => v.startsOn !== "" && v.endsOn !== "";
/** What the milestones cost, added up (`stagesTotal`). */
export const stagesTotal = (stages: readonly ProposedStage[]): number => stages.reduce((n, s) => n + s.amount, 0);
const endOf = (s: ProposedStage): string => s.endsOn ?? "";

/**
 * What is wrong with the sheet, as the one sentence it shows — or null (`quoteSheetProblem`). In the plan's order (§2),
 * the first that applies; the server checks the same by name and answers with the same words (messages.ts).
 * [datesChanged]: whether this save set or moved the period; a start that has passed is refused only then (§14.9).
 */
export function quoteSheetProblem(v: QuoteSheetValues, today: string, datesChanged: boolean): string | null {
  if (v.message.trim().length < MIN_QUOTE_MESSAGE) return "اكتب رسالة أوضح للعميل";
  for (const l of v.lines) {
    if (l.amount > 0 && l.label.trim() === "") return "اكتب اسمًا لكل بند";
    if (l.amount < 0 || l.amount > MAX_QUOTE_PRICE) return "اكتب مبلغ كل بند بالأرقام";
  }
  const priced = pricedLines(v);
  if (v.mode === "parts" && priced.length === 0) return "أضف بندًا واحدًا على الأقل بسعره";
  if (v.mode === "total" && priced.length > 0 && v.total <= 0) return "اكتب السعر الإجمالي، أو اختر سعر بالبنود";
  const price = priceOf(v);
  if (price < 0 || price > MAX_QUOTE_PRICE) return v.mode === "parts" ? "مجموع البنود أكبر من الحد المسموح" : "اكتب سعرًا صحيحًا بالأرقام";
  if ((v.startsOn === "") !== (v.endsOn === "")) return "اختر تاريخ البدء وتاريخ الانتهاء معًا";
  if (hasPeriod(v)) {
    if (datesChanged && v.startsOn < today) return "تاريخ البدء مضى، اختر تاريخًا جديدًا";
    if (datesChanged && v.startsOn > quoteDayPlus(today, 365)) return "تاريخ البدء بعيد، اختر تاريخًا خلال سنة";
    if (v.endsOn < v.startsOn) return "تاريخ الانتهاء قبل تاريخ البدء";
    if (quotePeriodDays(v.startsOn, v.endsOn) > MAX_QUOTE_DURATION_DAYS) return "المدة أطول من الحد المسموح";
  }
  if (v.stages.length > 0) {
    if (price <= 0 || !hasPeriod(v)) return "حدد السعر والمدة لتبقى المراحل، أو احذفها";
    for (const s of v.stages) {
      if (s.title.trim() === "") return "اكتب اسمًا لكل مرحلة";
      if (s.amount <= 0 || s.amount > MAX_QUOTE_PRICE) return "اكتب سعرًا لكل مرحلة";
      if (endOf(s) === "") return "اختر تاريخ انتهاء كل مرحلة";
      if (endOf(s) < v.startsOn || endOf(s) > v.endsOn) return `تاريخ انتهاء «${s.title.trim()}» خارج مدة التنفيذ`;
    }
    if (new Set(v.stages.map(endOf)).size < v.stages.length) return "لكل مرحلة تاريخ انتهاء مختلف";
    const sum = stagesTotal(v.stages);
    if (Math.round(sum * 100) !== Math.round(price * 100)) {
      return `مجموع المراحل ${riyals(sum)} ريال والسعر الإجمالي ${riyals(price)} ريال: يجب أن يتساويا`;
    }
  }
  return null;
}

/** The milestones in end-date order, an undated one last, ties as they were (`stagesByEnd`). */
export function stagesByEnd(stages: readonly ProposedStage[]): ProposedStage[] {
  return stages
    .map((s, i) => [i, s] as const)
    .sort(([ia, a], [ib, b]) => {
      const ea = endOf(a), eb = endOf(b);
      if ((ea !== "") !== (eb !== "")) return ea !== "" ? -1 : 1;
      return ea < eb ? -1 : ea > eb ? 1 : ia - ib;
    })
    .map(([, s]) => s);
}

/** A number field's text as riyals: whatever digits were typed (١٢٣ too), the grouping dropped; 0 when blank. */
export const quoteAmountOf = (text: string): number => {
  const digits = keepDigits(text);
  return digits === "" ? 0 : Number(digits);
};
/** A whole number of riyals as the fields show it, grouped («150,000»); '' for 0 (`quoteAmountText`). */
export const quoteAmountText = (v: number): string => (v > 0 ? groupDigits(Math.round(v)) : "");

// ---------------------------------------------------------------------------------------------------------------------
// The sheet as it is typed: the fields' texts, each row with a key of its own
// ---------------------------------------------------------------------------------------------------------------------

export interface SheetLine { key: string; label: string; amount: string }
export interface SheetStage { key: string; stage: ProposedStage; title: string; amount: string }
export interface SheetState {
  message: string;
  total: string;
  mode: QuotePriceMode;
  lines: SheetLine[];
  startsOn: string;
  endsOn: string;
  stages: SheetStage[];
  warranty: string;
  /** The last row key handed out, so a new row never takes a key a row had. */
  ids: number;
}

/** Every field from [v], the rows built again (`_take`): the milestones in end-date order, the amounts grouped. */
export function sheetOf(v: QuoteSheetValues): SheetState {
  let ids = 0;
  return {
    message: v.message,
    total: quoteAmountText(v.total),
    mode: v.mode,
    lines: v.lines.map((l) => ({ key: `l${++ids}`, label: l.label, amount: quoteAmountText(l.amount) })),
    startsOn: v.startsOn,
    endsOn: v.endsOn,
    stages: stagesByEnd(v.stages).map((s) => ({ key: `s${++ids}`, stage: s, title: s.title, amount: quoteAmountText(s.amount) })),
    warranty: v.warranty,
    ids,
  };
}

/** The sheet as it stands (`_values`): a milestone's name and the warranty trimmed. */
export function valuesOf(s: SheetState): QuoteSheetValues {
  return {
    message: s.message,
    total: quoteAmountOf(s.total),
    mode: s.mode,
    lines: s.lines.map((l) => ({ label: l.label, amount: quoteAmountOf(l.amount) })),
    startsOn: s.startsOn,
    endsOn: s.endsOn,
    stages: s.stages.map((r) => ({ ...r.stage, title: r.title.trim(), amount: quoteAmountOf(r.amount), endsOn: endOf(r.stage) })),
    warranty: s.warranty.trim(),
  };
}

/** «سعر إجمالي» or «سعر بالبنود» (`_pickMode`): back to a total with none typed takes the lines' sum, so switching loses
 *  nothing and never overwrites a typed total. */
export function pickMode(s: SheetState, mode: QuotePriceMode): SheetState {
  if (mode === s.mode) return s;
  const sum = linesTotal(valuesOf(s));
  const total = mode === "total" && quoteAmountOf(s.total) <= 0 && sum > 0 ? quoteAmountText(sum) : s.total;
  return { ...s, mode, total };
}

/** «أضف بندًا», or a quick name: a row more, up to twenty (`_addLine`). */
export function addLine(s: SheetState, label = ""): SheetState {
  if (s.lines.length >= MAX_PRICE_LINES) return s;
  return { ...s, ids: s.ids + 1, lines: [...s.lines, { key: `l${s.ids + 1}`, label, amount: "" }] };
}

/** The quick names not on a row yet (`_quickNames`). */
export const quickNamesLeft = (s: SheetState): string[] => {
  const used = new Set(s.lines.map((l) => l.label.trim()));
  return QUICK_LINE_NAMES.filter((n) => !used.has(n));
};

/** The day pickers' windows (`_pickStart`, `_pickEnd`, `_pickStageEnd`): where each opens, its first and last day. */
export interface DayWindow { initial: string; first: string; last: string }
const clampDay = (day: string, first: string, last: string): string => (day < first ? first : day > last ? last : day);
export function startWindow(s: SheetState, today: string): DayWindow {
  const last = quoteDayPlus(today, 365);
  return { initial: clampDay(s.startsOn || today, today, last), first: today, last };
}
export function endWindow(s: SheetState, today: string): DayWindow {
  const from = s.startsOn || today;
  const last = quoteDayPlus(from, MAX_QUOTE_DURATION_DAYS - 1);
  return { initial: clampDay(s.endsOn || from, from, last), first: from, last };
}
export function stageWindow(s: SheetState, key: string): DayWindow | null {
  if (s.startsOn === "" || s.endsOn === "") return null;
  const at = s.stages.findIndex((r) => r.key === key);
  if (at < 0) return null;
  let opensOn = s.startsOn;
  for (let i = at - 1; i >= 0; i--) {
    if (endOf(s.stages[i].stage) !== "") {
      opensOn = quoteDayPlus(endOf(s.stages[i].stage), 1);
      break;
    }
  }
  const own = endOf(s.stages[at].stage);
  return { initial: clampDay(own || opensOn, s.startsOn, s.endsOn), first: s.startsOn, last: s.endsOn };
}

/** «تاريخ البدء» picked: an end before it, or too far after it, is cleared (`_pickStart`). */
export function pickStart(s: SheetState, day: string): SheetState {
  const drop = s.endsOn !== "" && (s.endsOn < day || quotePeriodDays(day, s.endsOn) > MAX_QUOTE_DURATION_DAYS);
  return { ...s, startsOn: day, endsOn: drop ? "" : s.endsOn };
}
export const pickEnd = (s: SheetState, day: string): SheetState => ({ ...s, endsOn: day });
export const clearPeriod = (s: SheetState): SheetState => ({ ...s, startsOn: "", endsOn: "" });

/** «أضف مرحلة» waits for a price and a period (`_canStage`). */
export const canStage = (s: SheetState): boolean => priceOf(valuesOf(s)) > 0 && s.startsOn !== "" && s.endsOn !== "";
/** «أضف مرحلة»: a blank milestone with an id no milestone carries, up to twelve (`_addStage`). */
export function addStage(s: SheetState): SheetState {
  if (!canStage(s) || s.stages.length >= MAX_PROPOSED_STAGES) return s;
  const stage: ProposedStage = { id: nextStageId(valuesOf(s).stages), title: "", amount: 0, durationDays: 0, note: "", endsOn: "" };
  return { ...s, ids: s.ids + 1, stages: [...s.stages, { key: `s${s.ids + 1}`, stage, title: "", amount: "" }] };
}
/** A milestone's end day picked: the list kept in end-date order (`_pickStageEnd`). */
export function pickStageEnd(s: SheetState, key: string, day: string): SheetState {
  const rows = s.stages.map((r) => (r.key === key ? { ...r, stage: { ...r.stage, endsOn: day } } : r));
  const order = stagesByEnd(rows.map((r) => r.stage));
  return { ...s, stages: [...rows].sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage)) };
}

/** Where a dated milestone's row says it runs from: the period's start, or the day after the dated row before it. */
export function stageFrom(s: SheetState, i: number): string | null {
  if (endOf(s.stages[i].stage) === "" || s.startsOn === "") return null;
  for (let j = i - 1; j >= 0; j--) {
    if (endOf(s.stages[j].stage) !== "") return quoteDayPlus(endOf(s.stages[j].stage), 1);
  }
  return s.startsOn;
}
/** A dated milestone that ends outside the period: drawn red. */
export function stageOutside(s: SheetState, i: number): boolean {
  const end = endOf(s.stages[i].stage);
  return end !== "" && s.startsOn !== "" && s.endsOn !== "" && (end < s.startsOn || end > s.endsOn);
}

/** The line over «إرسال العرض» (`_footer`'s summary): the price, or «السعر بعد المعاينة»; then the period. */
export function summaryLine(v: QuoteSheetValues, today: string): string {
  const price = priceOf(v);
  return [
    price > 0 ? formatRiyals(price) : SHEET.afterVisit,
    ...(hasPeriod(v) && v.endsOn >= v.startsOn ? [sheetLine.stageFromTo(v.startsOn, v.endsOn, today)] : []),
  ].join(" · ");
}

// ---------------------------------------------------------------------------------------------------------------------
// What the sheet opens on, and what «إرسال العرض» files
// ---------------------------------------------------------------------------------------------------------------------

/** The sheet opened (`_openApplySheet`'s initial): on what was sent for an edit, the lines the cards list (an older
 *  offer's four cost lines as lines); a new offer on the standing message and the two first lines' names. */
export function initialValues(mine: Application | null, defaultMessage: string): QuoteSheetValues {
  const shown = mine ? shownPriceLines(mine) : [];
  return {
    message: mine ? mine.message : defaultMessage,
    total: mine && mine.price > 0 ? mine.price : 0,
    mode: mine?.priceMode ?? "total",
    lines: shown.length > 0 ? shown : FIRST_LINE_NAMES.map((label) => ({ label, amount: 0 })),
    startsOn: mine?.startsOn ?? "",
    endsOn: mine?.endsOn ?? "",
    stages: [...(mine?.proposedStages ?? [])].map((s) => ({ ...s, endsOn: endOf(s) })),
    warranty: mine?.warranty ?? "",
  };
}

/** An older offer's days, filed before the period: said under the empty period (`wasDays`). */
export const wasDaysOf = (mine: Application | null): number => (mine && !offerHasPeriod(mine) ? mine.durationDays : 0);

/** While a price round waits, the price and every amount are the talk's (0501's round_open), and the sheet says why. */
export function lockLineOf(mine: Application | null, awaiting: "customer" | "contractor" | null): string | null {
  if (!mine || mine.negotiation !== "countered") return null;
  return awaiting === "contractor" ? SHEET.lockMine : SHEET.lockTheirs;
}

/** What «إرسال العرض» files (`onSend`): the message trimmed, the price, the days (the period's, else an older offer's own),
 *  how it is priced, the priced lines, the period, the warranty and the milestones. */
export function quoteDraftOf(v: QuoteSheetValues, mine: Application | null): QuoteDraft {
  return {
    message: v.message.trim(),
    price: priceOf(v),
    priceMode: v.mode,
    priceLines: pricedLines(v),
    startsOn: v.startsOn,
    endsOn: v.endsOn,
    durationDays: hasPeriod(v) ? quotePeriodDays(v.startsOn, v.endsOn) : (mine?.durationDays ?? 0),
    warranty: v.warranty,
    proposedStages: v.stages,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The draft kept in this browser (quote_draft.dart): local only, keyed by the account AND the project
// ---------------------------------------------------------------------------------------------------------------------

export const QUOTE_DRAFT_PREFIX = "quoteDraft|";
export const quoteDraftKey = (account: string, project: string): string => `${QUOTE_DRAFT_PREFIX}${account}|${project}`;

/** [v] as the draft keeps it (`toJson`): every field as the sheet holds it. */
export const valuesJson = (v: QuoteSheetValues) => ({
  message: v.message, total: v.total, mode: v.mode,
  lines: v.lines.map((l) => ({ label: l.label, amount: l.amount })),
  startsOn: v.startsOn, endsOn: v.endsOn,
  stages: v.stages.map((s) => ({ id: s.id, title: s.title, amount: s.amount, durationDays: s.durationDays, note: s.note, endsOn: endOf(s) })),
  warranty: v.warranty,
});

/** A kept draft read back (`fromJson`); null for anything else, never a sheet half read. */
export function valuesFromJson(json: unknown): QuoteSheetValues | null {
  if (typeof json !== "object" || json === null || Array.isArray(json)) return null;
  const m = json as Record<string, unknown>;
  const text = (o: Record<string, unknown>, k: string) => (typeof o[k] === "string" ? (o[k] as string) : null);
  const amount = (o: Record<string, unknown>, k: string) => {
    const n = o[k];
    return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
  };
  const message = text(m, "message"), startsOn = text(m, "startsOn"), endsOn = text(m, "endsOn"), warranty = text(m, "warranty");
  const total = amount(m, "total");
  if (message === null || startsOn === null || endsOn === null || warranty === null || total === null) return null;
  if (!Array.isArray(m.lines) || !Array.isArray(m.stages)) return null;
  if ((startsOn !== "" && quoteDay(startsOn) === "") || (endsOn !== "" && quoteDay(endsOn) === "")) return null;
  if (m.mode !== "total" && m.mode !== "parts") return null;
  const lines: QuotePriceLine[] = [];
  for (const l of m.lines) {
    if (typeof l !== "object" || l === null) return null;
    const label = text(l as Record<string, unknown>, "label"), a = amount(l as Record<string, unknown>, "amount");
    if (label === null || a === null) return null;
    lines.push({ label, amount: a });
  }
  const stages: ProposedStage[] = [];
  for (const raw of m.stages) {
    if (typeof raw !== "object" || raw === null) return null;
    const s = raw as Record<string, unknown>;
    const id = text(s, "id"), title = text(s, "title"), note = text(s, "note"), end = text(s, "endsOn"), a = amount(s, "amount");
    if (!id || title === null || note === null || end === null || a === null || !Number.isInteger(s.durationDays)) return null;
    if (end !== "" && quoteDay(end) === "") return null;
    stages.push({ id, title, amount: a, durationDays: s.durationDays as number, note, endsOn: end });
  }
  return { message, total, mode: m.mode, lines, startsOn, endsOn, stages, warranty };
}

/** What a draft was begun over: the offer as the server last sent it, in every part an edit, a round or a decision
 *  moves; '' where there was no offer yet (`quoteDraftBase`). Server copy against server copy: no clock decides it. */
export function quoteDraftBase(a: (Application & { lostToHire?: boolean; filedPrice?: number; filedDurationDays?: number }) | null): string {
  if (!a) return "";
  const cents = (n: number) => Math.round(n * 100);
  return JSON.stringify([
    a.apiId ?? "", a.date, a.status, a.lostToHire === true, a.negotiation, a.message, cents(a.price), cents(a.filedPrice ?? 0),
    a.durationDays, a.filedDurationDays ?? 0, a.priceMode ?? "total",
    (a.priceLines ?? []).map((l) => [l.label, cents(l.amount)]),
    [cents(a.costLabour), cents(a.costMaterials), cents(a.costEquipment), cents(a.costOther)],
    a.startsOn ?? "", a.endsOn ?? "", a.warranty ?? "", a.materials, a.vat, cents(a.vatRate), a.validDays,
    a.proposedStages.map((s) => [s.id, s.title, cents(s.amount), s.durationDays, s.note, endOf(s)]),
    a.rounds.map((r) => [r.by, r.kind, cents(r.price), r.durationDays, r.note, r.at]),
  ]);
}

const store = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

/** [account]'s draft for [project], begun over [base] less than seven days ago; null otherwise. One look over the drafts
 *  each time the sheet opens: this project's that is not (another base, too old, unreadable) and any other too old or
 *  unreadable are forgotten (`QuoteDrafts.read`). A draft that cannot be keyed is neither read nor kept. */
export function readQuoteDraft(account: string, project: string, base: string, now = Date.now()): QuoteSheetValues | null {
  if (account === "" || project === "") return null;
  try {
    const s = store();
    if (!s) return null;
    const key = quoteDraftKey(account, project);
    let found: QuoteSheetValues | null = null;
    const keys: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(QUOTE_DRAFT_PREFIX)) keys.push(k);
    }
    for (const k of keys) {
      let kept: { savedAt: number; base: unknown; values: QuoteSheetValues | null } | null = null;
      try {
        const d = JSON.parse(s.getItem(k) ?? "null") as Record<string, unknown> | null;
        const at = typeof d?.savedAt === "string" ? Date.parse(d.savedAt) : NaN;
        if (d && !Number.isNaN(at)) kept = { savedAt: at, base: d.base, values: valuesFromJson(d.values) };
      } catch {
        kept = null;
      }
      const fresh = kept !== null && kept.values !== null && now - kept.savedAt <= QUOTE_DRAFT_KEPT_FOR_MS;
      if (k === key && fresh && kept!.base === base) found = kept!.values;
      else if (k === key || !fresh) s.removeItem(k);
    }
    return found;
  } catch {
    return null;
  }
}

/** Keeps [values] as [account]'s draft for [project], begun over [base] (`QuoteDrafts.write`). Quiet on failure. */
export function writeQuoteDraft(account: string, project: string, base: string, values: QuoteSheetValues, now = Date.now()): void {
  if (account === "" || project === "") return;
  try {
    store()?.setItem(quoteDraftKey(account, project), JSON.stringify({ savedAt: new Date(now).toISOString(), base, values: valuesJson(values) }));
  } catch {
    // A draft that fails to persist must never break the sheet it shadows.
  }
}

/** [account]'s draft for [project] is not kept: the offer went, or the sheet is back to the offer as it is. */
export function forgetQuoteDraft(account: string, project: string): void {
  if (account === "" || project === "") return;
  try {
    store()?.removeItem(quoteDraftKey(account, project));
  } catch {
    // Quiet, as every draft access.
  }
}

/** Every offer draft in this browser, whoever's: the sign-out's (`QuoteDrafts.forgetAll`). */
export function forgetAllQuoteDrafts(): void {
  try {
    const s = store();
    if (!s) return;
    const keys: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(QUOTE_DRAFT_PREFIX)) keys.push(k);
    }
    for (const k of keys) s.removeItem(k);
  } catch {
    // Quiet.
  }
}

/** A sheet that is [initial]'s again keeps no draft (`_untouched`). */
export const sameValues = (a: QuoteSheetValues, b: QuoteSheetValues): boolean => JSON.stringify(valuesJson(a)) === JSON.stringify(valuesJson(b));
