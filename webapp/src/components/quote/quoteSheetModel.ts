// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The contractor's quote sheet («تقديم عرض سعر» / «تعديل عرضك») as rules, with no React in them: the app's
 * `mobile-app/lib/ui/widgets/quotes/quote_form.dart` (QuoteFormSheet, stagesTotal, stagesDays, kQuoteSentHold) and the
 * send of `applications_section.dart`'s `_openApplySheet` at 74970d0a, field for field and sentence for sentence. The
 * sheet (QuoteSheet.tsx) draws these and calls them; a test holds every word here to the Dart.
 *
 * What the app's sheet no longer asks, and so neither does this one:
 *   * no tax (36c9ebfd, the owner, 18 Nov 2026: «can you remove them all?»): «الضريبة» is not asked or shown. A new
 *     offer files `vat` «unspecified»; an edit files back what the offer already held, so nothing stored is changed.
 *   * no validity window (6ebdb435, the owner, 16 Nov 2026: «the offer should never expire»): «السعر ساري لمدة» is gone,
 *     and a new or edited offer files `validDays` 0, whatever an older offer carried.
 *
 * And what it fills for the contractor (969f2cee, 08bc3eff, the owner, 15 Nov 2026): a cost line typed fills the total
 * with the lines' sum; with milestones the total is their prices added up and «مدة التنفيذ» their days, drawn locked,
 * and those sums are what is FILED, never a field — an edit of a staged offer filed with an older price cannot send two
 * totals.
 */
import type { QuoteDraft } from "@/lib/api/quotes";
import { keepDigits } from "@/lib/digits";
import { breakdownDisagrees, riyals } from "@/lib/models/offerBreakdown";
import { formatRiyals } from "@/lib/models/priceTalk";
import { nextStageId } from "@/lib/stageIds";
import {
  MAX_PROPOSED_STAGES,
  MAX_QUOTE_DURATION_DAYS,
  MAX_QUOTE_PRICE,
  stageProblem,
  type Application,
  type ProposedStage,
  type QuoteMaterials,
} from "@/lib/models/application";

/** How long the ✓ and «تم إرسال عرضك» stay on the sheet before it closes (`kQuoteSentHold`, 1.3 s). */
export const QUOTE_SENT_HOLD_MS = 1300;

/** The message the app's form takes: at least ten characters (the send's check), at most 500 (its field's maxLength). */
export const MIN_QUOTE_MESSAGE = 10;
export const MAX_QUOTE_MESSAGE = 500;

/** A milestone's name and note, as the field and the column take them (`ProposedStage.maxTitleLength`, `maxNoteLength`). */
export const MAX_STAGE_TITLE = 120;
export const MAX_STAGE_NOTE = 280;

/** What a staged bid costs: its milestones' prices added up (`stagesTotal`). The total drawn and the price filed. */
export const stagesTotal = (stages: readonly ProposedStage[]): number => stages.reduce((n, s) => n + s.amount, 0);

/** How long a staged bid takes: its milestones' days added up (`stagesDays`). «مدة التنفيذ» drawn and filed. */
export const stagesDays = (stages: readonly ProposedStage[]): number => stages.reduce((n, s) => n + s.durationDays, 0);

/** Every word the sheet says, as quote_form.dart and applications_section.dart say it. */
export const SHEET = {
  titleNew: "تقديم عرض سعر",
  titleEdit: "تعديل عرضك",
  close: "إغلاق",
  intro: "العروض التي تحمل سعرًا ومدة تصل للعميل مرتبة وقابلة للمقارنة.",
  priceSection: "السعر والمدة",
  termsSection: "شروط السعر",
  costSection: "تفصيل التكلفة (اختياري)",
  costNote: "العميل يقارن رقمك برقم غيرك. التفصيل يشرح الفرق بدل أن يخمّنه",
  shapeSection: "طريقة العرض",
  messageSection: "رسالتك للعميل",
  totalLabel: "السعر الإجمالي",
  priceHint: "اتركه فارغًا إذا كان السعر بعد المعاينة",
  priceCaption: "يُملأ تلقائيًا من تفصيل التكلفة، ويمكنك تعديله",
  daysLabel: "مدة التنفيذ",
  daysHint: "اختياري",
  materialsLabel: "المواد",
  labour: "المصنعية",
  materialsCost: "المواد",
  equipment: "المعدات",
  other: "أخرى (نقل، تصاريح)",
  lumpSum: "عرض إجمالي",
  staged: "عرض على مراحل",
  wholeLabel: "سعر المشروع كاملًا",
  wholeHint: "اكتب سعر المشروع كاملًا",
  wholeCaption: "هو نفسه السعر الإجمالي في الأعلى",
  stageTitleHint: "اسم المرحلة",
  stageAmountHint: "السعر",
  stageDaysHint: "المدة بالأيام",
  stageNoteHint: "ماذا تشمل هذه المرحلة؟",
  addStage: "أضف مرحلة",
  stagedTotalEmpty: "يظهر هنا مجموع أسعار المراحل",
  stagedTotalCaption: "يُحسب تلقائيًا من مجموع أسعار المراحل",
  stagedDaysEmpty: "يظهر هنا مجموع أيام المراحل",
  stagedDaysCaption: "يُحسب تلقائيًا من مجموع أيام المراحل",
  messageHint: "خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر",
  riyal: "ريال",
  day: "يوم",
  send: "إرسال العرض",
  sent: "تم إرسال عرضك",
  /** The page's line once the sheet closed on a completed write (the app's SnackBar). */
  told: "تم إرسال عرضك للعميل",
} as const;

/** The refusals the send says before anything goes, word for word. */
export const SHEET_PROBLEM = {
  message: "اكتب رسالة أوضح للعميل",
  stagedPrice: "مجموع أسعار المراحل أكبر من الحد المسموح",
  price: "اكتب سعرًا صحيحًا بالأرقام",
  stagedDays: "مجموع أيام المراحل أكبر من الحد المسموح",
  days: "اكتب مدة صحيحة بالأيام",
  lines: "اكتب بنود التكلفة بالأرقام",
  /** A write that failed with no sentence of its own (the sheet's catch-all). */
  failed: "تعذر إرسال عرضك، حاول مرة أخرى",
} as const;

/** «المرحلة 2». */
export const stageHeading = (i: number): string => `المرحلة ${i + 1}`;

/** The three answers to «المواد», in the app's order and in its words (`QuoteMaterials.label`). */
export const MATERIALS_CHOICES: readonly QuoteMaterials[] = ["unspecified", "included", "excluded"];
export const MATERIALS_CHOICE_LABEL: Readonly<Record<QuoteMaterials, string>> = {
  unspecified: "لم يحدد",
  included: "شامل المواد",
  excluded: "مصنعية فقط",
};

/** The sheet's fields as typed: the numbers as their fields hold them (digits, or nothing), the milestones as values. */
export interface QuoteFields {
  message: string;
  price: string;
  duration: string;
  materials: QuoteMaterials;
  labour: string;
  materialsCost: string;
  equipment: string;
  other: string;
  stages: ProposedStage[];
}

/** The four lines of «تفصيل التكلفة», in their grid order. */
export const COST_LINES = ["labour", "materialsCost", "equipment", "other"] as const;
export type CostLine = (typeof COST_LINES)[number];

/** A number as the app parses a field (`num.tryParse(text.trim().replaceAll(',', ''))`): null for one that is not. */
function tryParse(raw: string): number | null {
  const t = raw.trim().replaceAll(",", "");
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

/** A field's number, nothing or nonsense as 0 (the sheet's `_parse`). */
const parsed = (raw: string): number => tryParse(raw) ?? 0;

/** A field's digits only, Arabic-Indic folded, cut to its maxLength (the app's digitsOnly formatter and maxLength). */
export const digitsField = (raw: string, max: number): string => keepDigits(raw).slice(0, max);

/** The sheet opened: on what was sent for an edit, never overwritten by a default; on the contractor's standing answers
 *  for a new offer (`_openApplySheet`). */
export function fieldsFor(mine: Application | null, defaults: { message: string; materials: QuoteMaterials }): QuoteFields {
  const money = (v: number) => (v > 0 ? String(Math.round(v)) : "");
  return {
    message: mine ? mine.message : defaults.message,
    price: mine && mine.price > 0 ? String(Math.round(mine.price)) : "",
    duration: mine && mine.durationDays > 0 ? String(mine.durationDays) : "",
    materials: mine ? mine.materials : defaults.materials,
    labour: money(mine?.costLabour ?? 0),
    materialsCost: money(mine?.costMaterials ?? 0),
    equipment: money(mine?.costEquipment ?? 0),
    other: money(mine?.costOther ?? 0),
    stages: [...(mine?.proposedStages ?? [])],
  };
}

/** «تفصيل التكلفة» added up (`_linesTotal`). */
export const linesTotal = (f: QuoteFields): number => COST_LINES.reduce((n, k) => n + parsed(f[k]), 0);

/** A cost line typed: the line kept, and the total takes the lines' sum (`_fillTotalFromLines`). A staged bid's total is
 *  its milestones', so the lines leave it alone; lines cleared to nothing leave a price typed by hand alone. */
export function typeLine(f: QuoteFields, line: CostLine, raw: string): QuoteFields {
  const next = { ...f, [line]: digitsField(raw, 9) };
  if (next.stages.length > 0) return next;
  const sum = linesTotal(next);
  return sum > 0 ? { ...next, price: String(Math.round(sum)) } : next;
}

/** Every change to the milestones goes through here, so the price and the duration the sheet holds are always their sums:
 *  «عرض إجمالي» picked after them opens on those numbers (`_setStages`). */
export function setStages(f: QuoteFields, next: ProposedStage[]): QuoteFields {
  if (next.length === 0) return { ...f, stages: next };
  const total = stagesTotal(next);
  const days = stagesDays(next);
  return { ...f, stages: next, price: total > 0 ? String(Math.round(total)) : "", duration: days > 0 ? String(days) : "" };
}

/** «عرض إجمالي» or «عرض على مراحل» (`_stagedToggle`). The answer already picked changes nothing (tapped again it used to
 *  replace every milestone with one blank row); back to a lump sum keeps the sums; the price and the days typed become the
 *  first milestone's, so switching loses neither. */
export function pickStaged(f: QuoteFields, staged: boolean): QuoteFields {
  if (staged === f.stages.length > 0) return f;
  if (!staged) return { ...f, stages: [] };
  const typed = parsed(f.price);
  const typedDays = parsed(f.duration);
  return setStages(f, [{
    id: nextStageId([]),
    title: "",
    amount: typed > 0 && typed <= MAX_QUOTE_PRICE ? typed : 0,
    durationDays: typedDays > 0 && typedDays <= MAX_QUOTE_DURATION_DAYS ? Math.trunc(typedDays) : 0,
    note: "",
  }]);
}

/** «أضف مرحلة»: a blank milestone with an id no milestone carries, up to twelve. */
export function addStage(f: QuoteFields): QuoteFields {
  if (f.stages.length >= MAX_PROPOSED_STAGES) return f;
  return setStages(f, [...f.stages, { id: nextStageId(f.stages), title: "", amount: 0, durationDays: 0, note: "" }]);
}

/** A milestone's ✕: never the last one (the toggle is how a staged bid becomes a lump sum). */
export function removeStage(f: QuoteFields, i: number): QuoteFields {
  if (f.stages.length <= 1) return f;
  return setStages(f, f.stages.filter((_, j) => j !== i));
}

/** One milestone's field typed: its name and note as typed (cut to the column), its price and days as digits. */
export function editStage(f: QuoteFields, i: number, patch: Partial<Pick<ProposedStage, "title" | "note">> & { amount?: string; durationDays?: string }): QuoteFields {
  return setStages(f, f.stages.map((st, j) => {
    if (j !== i) return st;
    const next = { ...st };
    if (patch.title !== undefined) next.title = patch.title.slice(0, MAX_STAGE_TITLE);
    if (patch.note !== undefined) next.note = patch.note.slice(0, MAX_STAGE_NOTE);
    if (patch.amount !== undefined) next.amount = Number(digitsField(patch.amount, 9) || 0);
    if (patch.durationDays !== undefined) next.durationDays = Number(digitsField(patch.durationDays, 4) || 0);
    return next;
  }));
}

/** The milestones' line beside «أضف مرحلة»: «المجموع 30,000 ريال · 14 يوم», each half only when there is one. */
export function stagesLine(stages: readonly ProposedStage[]): string {
  const total = stagesTotal(stages);
  const days = stagesDays(stages);
  return [total > 0 ? `المجموع ${formatRiyals(total)}` : "", days > 0 ? `${days} ${SHEET.day}` : ""].filter(Boolean).join(" · ");
}

/** The lines' sum under them, live, beside the total — red when the two disagree (`_breakdownTotalLine`); null with no lines. */
export function breakdownLine(f: QuoteFields): { text: string; disagrees: boolean } | null {
  const sum = linesTotal(f);
  if (sum <= 0) return null;
  const stated = parsed(f.price);
  const disagrees = breakdownDisagrees(sum, stated);
  return {
    text: disagrees
      ? `مجموع البنود ${riyals(sum)} ريال، والمبلغ المعلن ${riyals(stated)} ريال`
      : `مجموع البنود ${riyals(sum)} ريال`,
    disagrees,
  };
}

/** What «إرسال العرض» answers: a sentence and nothing sent, or the terms to file — with the lines' sum and the price, for
 *  the question asked before lines that do not add up go. */
export type QuoteCheck =
  | { ok: false; problem: string }
  | { ok: true; draft: QuoteDraft; parts: number; price: number; asks: boolean };

/** A money term as the cubit files it (`_safeMoney`): never negative, never past the cap. */
const safeMoney = (v: number): number => (!Number.isFinite(v) || v <= 0 ? 0 : Math.min(v, MAX_QUOTE_PRICE));

/**
 * The send's checks, in the app's order (`_openApplySheet`'s onSubmit and the cubit's clamps): the message, each
 * milestone by name before the total, the price (a staged bid's is its milestones' sum, never the field), the duration (a
 * staged bid's is their days), the four lines (blank is a legitimate answer, nonsense is not and must not round to zero);
 * then the terms filed: no validity window (validDays 0) and no tax asked (vat: what an edited offer held, else
 * «unspecified»).
 */
export function checkQuote(f: QuoteFields, mine: Application | null): QuoteCheck {
  const text = f.message.trim();
  if (text.length < MIN_QUOTE_MESSAGE) return { ok: false, problem: SHEET_PROBLEM.message };

  const stageError = stageProblem(f.stages);
  if (stageError) return { ok: false, problem: stageError };

  const staged = f.stages.length > 0;
  const rawPrice = f.price.trim();
  const price = staged ? stagesTotal(f.stages) : rawPrice === "" ? 0 : (tryParse(rawPrice) ?? -1);
  if (price < 0 || price > MAX_QUOTE_PRICE) return { ok: false, problem: staged ? SHEET_PROBLEM.stagedPrice : SHEET_PROBLEM.price };

  const rawDays = f.duration.trim();
  const days = staged ? stagesDays(f.stages) : rawDays === "" ? 0 : /^\d+$/.test(rawDays) ? Number(rawDays) : -1;
  if (days < 0 || days > MAX_QUOTE_DURATION_DAYS) return { ok: false, problem: staged ? SHEET_PROBLEM.stagedDays : SHEET_PROBLEM.days };

  const line = (raw: string): number | null => {
    if (raw.trim() === "") return 0;
    const n = tryParse(raw);
    return n === null || n < 0 || n > MAX_QUOTE_PRICE ? null : n;
  };
  const [labour, materialsCost, equipment, other] = COST_LINES.map((k) => line(f[k]));
  if (labour === null || materialsCost === null || equipment === null || other === null) return { ok: false, problem: SHEET_PROBLEM.lines };

  const parts = labour + materialsCost + equipment + other;
  const draft: QuoteDraft = {
    message: text,
    price: safeMoney(price),
    durationDays: days <= 0 ? 0 : Math.min(days, MAX_QUOTE_DURATION_DAYS),
    // An offer never expires (6ebdb435): no window is asked, and none is filed.
    validDays: 0,
    materials: f.materials,
    // No tax is asked (36c9ebfd): an edit files back what the offer held, a new offer says nothing.
    vat: mine?.vat ?? "unspecified",
    costLabour: safeMoney(labour),
    costMaterials: safeMoney(materialsCost),
    costEquipment: safeMoney(equipment),
    costOther: safeMoney(other),
    proposedStages: f.stages.slice(0, MAX_PROPOSED_STAGES).map((st) => ({ ...st })),
  };
  return { ok: true, draft, parts, price, asks: breakdownDisagrees(parts, price) };
}
