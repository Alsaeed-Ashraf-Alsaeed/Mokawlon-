// منصة مقاولون — the contractor's offer sheet as rules (components/quote/quoteSheetModel.ts), held to the app's
// quote_form.dart (945127ae0, 4c4af9409, fc7315bbe) and to applications_section.dart's _openApplySheet: every word, the
// checks in the app's order (quoteSheetProblem), the sheet's moves, the draft kept in the browser, and the body D13 is sent,
// through the build's engine as a browser sends it.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FIRST_LINE_NAMES,
  MAX_QUOTE_MESSAGE,
  QUICK_LINE_NAMES,
  QUOTE_DRAFT_SAVE_AFTER_MS,
  QUOTE_SENT_HOLD_MS,
  SHEET,
  addLine,
  addStage,
  canStage,
  endWindow,
  initialValues,
  lockLineOf,
  pickMode,
  pickStageEnd,
  pickStart,
  quickNamesLeft,
  quoteAmountOf,
  quoteDraftBase,
  quoteDraftOf,
  quoteCaretKept,
  quoteMessageTooLong,
  quoteMessageTyped,
  quoteSheetProblem,
  readQuoteDraft,
  sheetLine,
  sheetOf,
  stageWindow,
  stagesByEnd,
  startWindow,
  summaryLine,
  valuesFromJson,
  valuesJson,
  valuesOf,
  writeQuoteDraft,
  type QuoteSheetValues,
} from "@/components/quote/quoteSheetModel";
import { BAR, myOfferHref, notPicked, quoteStanding } from "@/components/quote/myQuoteStanding";
import { applicationFromJson, type Application, type ProposedStage } from "@/lib/models/application";
import { quoteDayPlus } from "@/lib/models/quoteTerms";

const ROOT = join(__dirname, "../../../..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const repo = (p: string) => readFileSync(join(ROOT, p), "utf8");

const TODAY = "2026-11-23";
const st = (id: string, amount: number, endsOn: string, title = "مرحلة"): ProposedStage => ({ id, title, amount, durationDays: 0, note: "", endsOn });
const values = (extra: Partial<QuoteSheetValues> = {}): QuoteSheetValues => ({
  message: "نستطيع البدء خلال أسبوع", total: 0, mode: "total", lines: [], startsOn: "", endsOn: "", stages: [], warranty: "", ...extra,
});
const quote = (extra: Record<string, unknown> = {}): Application =>
  applicationFromJson({ message: "نستطيع البدء خلال أسبوع", status: "pending", price: 15000, durationDays: 10, validDays: 14, materials: "included", vat: "excluded", vatRate: 15, ...extra });

describe("the words are the app's (quote_form.dart, applications_section.dart)", () => {
  it("every word of the sheet, quoted as the Dart writes it", () => {
    const form = dart("ui/widgets/quotes/quote_form.dart");
    const { lockMine, lockTheirs, told, ...own } = SHEET;
    for (const [k, w] of Object.entries(own)) expect(form, k).toContain(`'${w}'`);
    const sheet = dart("ui/widgets/applications_section.dart");
    for (const w of [lockMine, lockTheirs, told]) expect(sheet).toContain(`'${w}'`);
    expect(form).toContain(`const List<String> kQuickLineNames = <String>[${QUICK_LINE_NAMES.map((n) => `'${n}'`).join(", ")}];`);
    expect(form).toContain(`const List<String> kFirstLineNames = <String>[${FIRST_LINE_NAMES.map((n) => `'${n}'`).join(", ")}];`);
    expect(form).toContain("const Duration kQuoteSentHold = Duration(milliseconds: 1300);");
    expect(QUOTE_SENT_HOLD_MS).toBe(1300);
    expect(form).toContain("const Duration kQuoteDraftSaveAfter = Duration(milliseconds: 600);");
    expect(QUOTE_DRAFT_SAVE_AFTER_MS).toBe(600);
    // The lines built round a number or a day, each the Dart's interpolation.
    for (const pin of [
      "_caption('مجموع البنود ${formatRiyals(v.linesTotal)}')", "'ميزانية العميل: $budget'", "'موعد البدء الذي طلبه العميل: $asked'",
      "'المدة: ${quoteDaysLabel(quotePeriodDays(v.startsOn, v.endsOn))}'", "_caption('كانت المدة في عرضك ${quoteDaysLabel(widget.wasDays)}')",
      "_caption('بدأت المدة في ${quoteDayLabel(v.startsOn, today: today)}')",
      "'مجموع المراحل ${formatAmount(sum)} من ${formatAmount(v.price)} · المتبقي ${formatRiyals(left)}'",
      "_caption('من ${quoteDayLabel(from, today: today)} إلى ${quoteDayLabel(s.endsOn, today: today)}')",
      "_caption('كانت ${quoteDaysLabel(s.durationDays)} · اختر تاريخ الانتهاء')",
    ]) expect(form).toContain(pin);
    expect(sheetLine.linesSum(910000)).toBe("مجموع البنود 910,000 ريال");
    expect(sheetLine.budget("من 20,000 إلى 40,000 ريال")).toBe("ميزانية العميل: من 20,000 إلى 40,000 ريال");
    expect(sheetLine.periodDays(31)).toBe("المدة: 31 يومًا");
    expect(sheetLine.wasDays(2)).toBe("كانت المدة في عرضك يومان");
    expect(sheetLine.stagesSum(30000, 50000)).toBe("مجموع المراحل 30,000 من 50,000 · المتبقي 20,000 ريال");
    expect(sheetLine.stagesSum(60000, 50000)).toBe("مجموع المراحل 60,000 من 50,000 · المتبقي -10,000 ريال");
    expect(sheetLine.stageWas(7)).toBe("كانت 7 أيام · اختر تاريخ الانتهاء");
  });

  it("nothing of «شروط السعر», tax, validity, materials or the four fixed cost fields is asked any more", () => {
    const form = dart("ui/widgets/quotes/quote_form.dart");
    // Named only in the header's «Gone:», never as words the sheet says.
    for (const gone of ["'شروط السعر'", "'طريقة العرض'", "'السعر ساري لمدة'", "'الضريبة'", "QuoteMaterials.values", "costLabour"]) expect(form).not.toContain(gone);
    const words = JSON.stringify(SHEET);
    for (const gone of ["شروط السعر", "طريقة العرض", "الضريبة", "شامل المواد", "مصنعية فقط"]) expect(words).not.toContain(gone);
  });

  it("the bar's standing (myQuoteStatus) and its doors, word for word", () => {
    const sheet = dart("ui/widgets/applications_section.dart");
    const status = sheet.slice(sheet.indexOf("myQuoteStatus(ServiceApplication mine) {"), sheet.indexOf("String? offerStandingWord"));
    const labels = [...status.matchAll(/label: '([^']+)'/g)].map((m) => m[1]);
    expect(labels).toEqual(["تم قبول عرضك", "سحبت هذا العرض", "لم يتم اختيار عرضك", "لم يتم قبول عرضك", "عرضك قيد المراجعة"]);
    const page = dart("ui/pages/full_asked_service_page.dart");
    expect(page).toContain(`_barButton(Icons.visibility_outlined, '${BAR.details}', _openMyQuote)`);
    expect(page).toContain(`_barButton(Icons.send, '${BAR.apply}', apply)`);
    const mine = dart("ui/pages/my_quote_page.dart");
    expect(mine).toContain(`icon: Icon(applied ? Icons.edit : Icons.send, size: 17.r),`);
    expect(mine).toContain(`label: Text(applied ? '${BAR.edit}' : '${BAR.apply}',`);
  });

});

describe("the standing on the bar", () => {
  it("myQuoteStatus's order: accepted, withdrawn, not picked, refused, waiting", () => {
    expect(quoteStanding(quote({ status: "approved" }))).toMatchObject({ tone: "accepted", label: "تم قبول عرضك" });
    expect(quoteStanding(quote({ status: "withdrawn" }))).toMatchObject({ tone: "withdrawn", label: "سحبت هذا العرض" });
    expect(quoteStanding({ ...quote({ status: "rejected" }), lostToHire: true })).toMatchObject({ tone: "notPicked", label: "لم يتم اختيار عرضك" });
    expect(quoteStanding(quote({ status: "rejected" }))).toMatchObject({ tone: "refused", label: "لم يتم قبول عرضك" });
    expect(quoteStanding(quote())).toMatchObject({ tone: "waiting", label: "عرضك قيد المراجعة" });
    // The mark alone is not «not picked»: a pending quote with it is waiting (the app's notPicked holds it to a refusal).
    expect(notPicked({ ...quote(), lostToHire: true })).toBe(false);
  });
  it("D12's lostToHire is read, only when true, and the bar says «لم يتم اختيار عرضك» from it", async () => {
    const { applicationFromMine } = await import("@/lib/api/quotes");
    const row = (extra: Record<string, unknown>) => ({ id: "q1", message: "نستطيع البدء خلال أسبوع", status: "rejected", price: 15000, filedAt: "2026-10-22T08:00:00.000Z", ...extra });
    const lost = applicationFromMine(row({ lostToHire: true }));
    expect(lost.lostToHire).toBe(true);
    expect(quoteStanding(lost).label).toBe("لم يتم اختيار عرضك");
    for (const v of [false, undefined, "true"]) expect("lostToHire" in applicationFromMine(row({ lostToHire: v }))).toBe(false);
    expect(quoteStanding(applicationFromMine(row({ lostToHire: false }))).label).toBe("لم يتم قبول عرضك");
  });
  it("«تفاصيل عرضك» opens «عرضي على هذا المشروع» by the project's id; a Firebase build, «عروضي»", () => {
    expect(myOfferHref("01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b", "api")).toBe("/me/offers/01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b");
    expect(myOfferHref("a b", "api")).toBe("/me/offers/a%20b");
    expect(myOfferHref("2026-10-23 09:00:00.000000", "firebase")).toBe("/me/offers");
  });
});

describe("the checks before sending, in the app's order (quoteSheetProblem)", () => {
  it("each refusal in its sentence, word for word, the first that applies", () => {
    const P = (v: Partial<QuoteSheetValues>, changed = true) => quoteSheetProblem(values(v), TODAY, changed);
    const period = { startsOn: "2026-12-01", endsOn: "2026-12-31" };
    const cases: [Partial<QuoteSheetValues>, string | null][] = [
      [{ message: " قصير " }, "اكتب رسالة أوضح للعميل"],
      [{ lines: [{ label: " ", amount: 5 }] }, "اكتب اسمًا لكل بند"],
      [{ lines: [{ label: "المواد", amount: 100000001 }] }, "اكتب مبلغ كل بند بالأرقام"],
      [{ mode: "parts", lines: [{ label: "المصنعية", amount: 0 }] }, "أضف بندًا واحدًا على الأقل بسعره"],
      [{ lines: [{ label: "المصنعية", amount: 5000 }] }, "اكتب السعر الإجمالي، أو اختر سعر بالبنود"],
      [{ total: 100000001 }, "اكتب سعرًا صحيحًا بالأرقام"],
      [{ mode: "parts", lines: [{ label: "أ", amount: 60000000 }, { label: "ب", amount: 60000000 }] }, "مجموع البنود أكبر من الحد المسموح"],
      [{ startsOn: "2026-12-01" }, "اختر تاريخ البدء وتاريخ الانتهاء معًا"],
      [{ startsOn: "2026-11-22", endsOn: "2026-12-01" }, "تاريخ البدء مضى، اختر تاريخًا جديدًا"],
      [{ startsOn: "2027-11-24", endsOn: "2027-12-01" }, "تاريخ البدء بعيد، اختر تاريخًا خلال سنة"],
      [{ startsOn: "2026-12-05", endsOn: "2026-12-01" }, "تاريخ الانتهاء قبل تاريخ البدء"],
      [{ startsOn: "2026-12-01", endsOn: "2036-12-01" }, "المدة أطول من الحد المسموح"],
      [{ stages: [st("p1", 5000, "2026-12-10")], ...period }, "حدد السعر والمدة لتبقى المراحل، أو احذفها"],
      [{ total: 5000, stages: [st("p1", 5000, "2026-12-10")] }, "حدد السعر والمدة لتبقى المراحل، أو احذفها"],
      [{ total: 5000, ...period, stages: [st("p1", 5000, "2026-12-10", " ")] }, "اكتب اسمًا لكل مرحلة"],
      [{ total: 5000, ...period, stages: [st("p1", 0, "2026-12-10")] }, "اكتب سعرًا لكل مرحلة"],
      [{ total: 5000, ...period, stages: [st("p1", 5000, "")] }, "اختر تاريخ انتهاء كل مرحلة"],
      [{ total: 5000, ...period, stages: [st("p1", 5000, "2027-01-02", " الهدم ")] }, "تاريخ انتهاء «الهدم» خارج مدة التنفيذ"],
      [{ total: 5000, ...period, stages: [st("p1", 2500, "2026-12-10"), st("p2", 2500, "2026-12-10")] }, "لكل مرحلة تاريخ انتهاء مختلف"],
      [{ total: 5000, ...period, stages: [st("p1", 2000, "2026-12-10")] }, "مجموع المراحل 2,000 ريال والسعر الإجمالي 5,000 ريال: يجب أن يتساويا"],
      [{ total: 5000, ...period, stages: [st("p1", 2000, "2026-12-10"), st("p2", 3000, "2026-12-31")] }, null],
      // An empty price is «after a site visit», and an empty period too.
      [{}, null],
      [{ mode: "parts", lines: [{ label: "المصنعية", amount: 9000 }, { label: "المواد", amount: 0 }] }, null],
    ];
    for (const [v, want] of cases) expect(P(v), JSON.stringify(v)).toBe(want);
    // A start that has passed is refused only when this save set or moved the period (§14.9).
    expect(P({ startsOn: "2026-11-01", endsOn: "2026-12-01" }, false)).toBeNull();
    // The server's words for the same terms are the same sentences (api_messages.dart, 0501).
    const messages = dart("data/api/api_messages.dart");
    for (const w of ["اكتب اسمًا لكل بند", "أضف بندًا واحدًا على الأقل بسعره", "اختر تاريخ البدء وتاريخ الانتهاء معًا", "حدد السعر والمدة لتبقى المراحل، أو احذفها"]) {
      expect(messages).toContain(`'${w}'`);
    }
    const form = dart("ui/widgets/quotes/quote_form.dart");
    const rule = form.slice(form.indexOf("String? quoteSheetProblem("), form.indexOf("List<ProposedStage> stagesByEnd("));
    const order = [...rule.matchAll(/return '([^'$]+)/g)].map((m) => m[1]);
    expect(order.slice(0, 5)).toEqual(["اكتب رسالة أوضح للعميل", "اكتب اسمًا لكل بند", "اكتب مبلغ كل بند بالأرقام", "أضف بندًا واحدًا على الأقل بسعره", "اكتب السعر الإجمالي، أو اختر سعر بالبنود"]);
    expect(order.slice(5)).toEqual(["اختر تاريخ البدء وتاريخ الانتهاء معًا", "تاريخ البدء مضى، اختر تاريخًا جديدًا", "تاريخ البدء بعيد، اختر تاريخًا خلال سنة", "تاريخ الانتهاء قبل تاريخ البدء", "المدة أطول من الحد المسموح", "حدد السعر والمدة لتبقى المراحل، أو احذفها", "اكتب اسمًا لكل مرحلة", "اكتب سعرًا لكل مرحلة", "اختر تاريخ انتهاء كل مرحلة", "تاريخ انتهاء «", "لكل مرحلة تاريخ انتهاء مختلف", "مجموع المراحل "]);
  });

  it("the milestones in end-date order, an undated one last, ties as they were", () => {
    const list = [st("a", 1, ""), st("b", 1, "2026-12-20"), st("c", 1, "2026-12-05"), st("d", 1, "2026-12-20"), st("e", 1, "")];
    expect(stagesByEnd(list).map((s) => s.id)).toEqual(["c", "b", "d", "a", "e"]);
  });
});

describe("the sheet's moves", () => {
  it("amounts take Arabic digits and grouping; the mode switch keeps a typed total and takes the lines' sum into an empty one", () => {
    expect(quoteAmountOf("١٥٠,٠٠٠")).toBe(150000);
    expect(quoteAmountOf("")).toBe(0);
    let s = sheetOf(values({ lines: [{ label: "المصنعية", amount: 9000 }, { label: "المواد", amount: 6000 }] }));
    s = pickMode(s, "parts");
    expect(valuesOf(s).mode).toBe("parts");
    s = pickMode(s, "total");
    expect(s.total).toBe("15,000");
    s = pickMode(pickMode({ ...s, total: "20,000" }, "parts"), "total");
    expect(s.total).toBe("20,000");
  });

  it("lines up to twenty, the quick names not yet on a row", () => {
    let s = sheetOf(initialValues(null, ""));
    expect(s.lines.map((l) => l.label)).toEqual(["المصنعية", "المواد"]);
    expect(quickNamesLeft(s)).toEqual(["المعدات", "النقل", "التصاريح"]);
    s = addLine(s, "النقل");
    expect(quickNamesLeft(s)).toEqual(["المعدات", "التصاريح"]);
    for (let i = 0; i < 30; i++) s = addLine(s);
    expect(s.lines).toHaveLength(20);
    expect(new Set(s.lines.map((l) => l.key)).size).toBe(20);
  });

  it("the day windows: a start from today to a year on; an end within 3650 days of it; a milestone inside the period", () => {
    let s = sheetOf(values());
    expect(startWindow(s, TODAY)).toEqual({ initial: TODAY, first: TODAY, last: "2027-11-23" });
    s = pickStart(s, "2026-12-01");
    expect(endWindow(s, TODAY)).toEqual({ initial: "2026-12-01", first: "2026-12-01", last: "2036-11-27" });
    s = { ...s, endsOn: "2026-12-31" };
    // A start moved after the end clears the end.
    expect(pickStart(s, "2027-01-05").endsOn).toBe("");
    expect(pickStart(s, "2026-12-10").endsOn).toBe("2026-12-31");
  });

  it("«أضف مرحلة» waits for a price and a period, stops at twelve; a picked end keeps the list in end-date order", () => {
    let s = sheetOf(values());
    expect(canStage(s)).toBe(false);
    expect(addStage(s)).toBe(s);
    s = sheetOf(values({ total: 30000, startsOn: "2026-12-01", endsOn: "2026-12-31" }));
    for (let i = 0; i < 15; i++) s = addStage(s);
    expect(s.stages).toHaveLength(12);
    expect(s.stages.map((r) => r.stage.id).slice(0, 3)).toEqual(["p1", "p2", "p3"]);
    s = { ...s, stages: s.stages.slice(0, 2) };
    s = pickStageEnd(s, s.stages[1].key, "2026-12-10");
    expect(s.stages.map((r) => r.stage.id)).toEqual(["p2", "p1"]);
    expect(stageWindow(s, s.stages[1].key)).toEqual({ initial: "2026-12-11", first: "2026-12-01", last: "2026-12-31" });
  });

  it("the summary over «إرسال العرض»: the price or «السعر بعد المعاينة», then the period", () => {
    expect(summaryLine(values(), TODAY)).toBe("السعر بعد المعاينة");
    expect(summaryLine(values({ total: 150000, startsOn: "2026-12-01", endsOn: "2027-01-31" }), TODAY)).toBe("150,000 ريال · من 1 ديسمبر إلى 31 يناير 2027");
  });
});

describe("the sheet opens on what was sent, or on the standing message", () => {
  it("a new offer: the standing message and the two first lines' names; an edit: its terms, an older offer's cost lines as lines", () => {
    expect(initialValues(null, "رسالتي")).toEqual(values({ message: "رسالتي", lines: [{ label: "المصنعية", amount: 0 }, { label: "المواد", amount: 0 }] }));
    const old = initialValues(quote({ costLabour: 9000, costMaterials: 6000 }), "x");
    expect(old).toMatchObject({ total: 15000, mode: "total", lines: [{ label: "المصنعية", amount: 9000 }, { label: "المواد", amount: 6000 }] });
    const mine = quote({ priceMode: "parts", priceLines: [{ label: "النقل", amount: 15000 }], startsOn: "2026-12-01", endsOn: "2026-12-10", warranty: "سنة" });
    expect(initialValues(mine, "x")).toMatchObject({ mode: "parts", lines: [{ label: "النقل", amount: 15000 }], startsOn: "2026-12-01", endsOn: "2026-12-10", warranty: "سنة" });
  });

  it("while a price round waits, the lock line says whose answer it waits for", () => {
    expect(lockLineOf(quote(), "contractor")).toBeNull();
    expect(lockLineOf(quote({ negotiation: "countered" }), "contractor")).toBe("ردّ على السعر المقترح أولًا من «مسار عرضك»");
    expect(lockLineOf(quote({ negotiation: "countered" }), "customer")).toBe("بانتظار رد العميل على سعرك");
  });

  it("what is filed: the message trimmed, the period's days or an older offer's own, the priced lines alone", () => {
    const v = values({ message: "  نستطيع البدء خلال أسبوع  ", mode: "parts", lines: [{ label: " المصنعية ", amount: 9000 }, { label: "المواد", amount: 0 }], startsOn: "2026-12-01", endsOn: "2026-12-10" });
    expect(quoteDraftOf(v, null)).toEqual({
      message: "نستطيع البدء خلال أسبوع", price: 9000, priceMode: "parts", priceLines: [{ label: "المصنعية", amount: 9000 }],
      startsOn: "2026-12-01", endsOn: "2026-12-10", durationDays: 10, warranty: "", proposedStages: [],
    });
    expect(quoteDraftOf(values(), quote({ durationDays: 21 })).durationDays).toBe(21);
  });
});

describe("the draft kept in this browser (quote_draft.dart)", () => {
  const box = new Map<string, string>();
  beforeEach(() => {
    box.clear();
    vi.stubGlobal("window", { localStorage: {
      get length() { return box.size; }, key: (i: number) => [...box.keys()][i] ?? null, getItem: (k: string) => box.get(k) ?? null,
      setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k),
    } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("read back whole, keyed by the account and the project, for seven days, and only over the offer it began on", () => {
    const v = values({ total: 5000, lines: [{ label: "المصنعية", amount: 0 }], stages: [st("p1", 0, "", "")] });
    expect(valuesFromJson(JSON.parse(JSON.stringify(valuesJson(v))))).toEqual(v);
    expect(valuesFromJson({ ...valuesJson(v), mode: "x" })).toBeNull();
    const now = Date.parse("2026-11-23T10:00:00Z");
    writeQuoteDraft("acc", "p1", "", v, now);
    expect([...box.keys()]).toEqual(["quoteDraft|acc|p1"]);
    expect(readQuoteDraft("acc", "p1", "", now + 1000)).toEqual(v);
    expect(readQuoteDraft("other", "p1", "", now)).toBeNull();
    // Another base (the offer moved since): dropped.
    expect(readQuoteDraft("acc", "p1", quoteDraftBase(quote()), now)).toBeNull();
    expect(box.size).toBe(0);
    writeQuoteDraft("acc", "p1", "", v, now);
    expect(readQuoteDraft("acc", "p1", "", now + 7 * 24 * 3600 * 1000 + 1)).toBeNull();
    // Nobody to key it by: neither kept nor read.
    writeQuoteDraft("", "p1", "", v, now);
    expect(box.size).toBe(0);
    const keep = dart("ui/widgets/quotes/quote_draft.dart");
    expect(keep).toContain("const String kQuoteDraftPrefix = 'quoteDraft|';");
    expect(keep).toContain("const Duration kQuoteDraftKeptFor = Duration(days: 7);");
  });
});

describe("the body D13 is sent: the app's quoteDraftToApi, through the build's engine", () => {
  const api = vi.hoisted(() => ({ sent: [] as Array<{ method: string; url: string; body: unknown }>, answers: [] as Array<{ status: number; body?: unknown }> }));
  beforeEach(() => {
    api.sent.length = 0; api.answers.length = 0;
    vi.stubGlobal("fetch", async (url: string, init: { method: string; body?: string }) => {
      api.sent.push({ method: init.method, url, body: init.body === undefined ? undefined : JSON.parse(init.body) });
      const a = api.answers.shift() ?? { status: 500, body: { error: { code: "internal" } } };
      return new Response(JSON.stringify(a.body ?? {}), { status: a.status });
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  const P = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
  const PROJECT = { customerPhone: "", id: P, customerName: "", projectSummary: "", projectLocation: "" };
  const refusal = (status: number, code: string, reason?: string) => ({ status, body: { error: { code, ...(reason ? { reason } : {}) } } });

  it("an edit of an older quote (fourteen days, VAT excluded): no tax, validity or cost lines sent, its days kept, the keys the route declares", async () => {
    const { apiQuoteEngine } = await import("@/components/offers/apiQuoteEngine");
    const mine = quote({ validDays: 14, vat: "excluded", vatRate: 15 });
    const draft = quoteDraftOf({ ...initialValues(mine, ""), total: 12500 }, mine);
    expect(quoteSheetProblem({ ...initialValues(mine, ""), total: 12500 }, TODAY, false)).toBeNull();
    api.answers.push({ status: 200, body: { id: "q1", isNew: false, status: "pending" } }, refusal(500, "internal"));
    expect(await apiQuoteEngine.file(PROJECT, "", draft, null)).toMatchObject({ ok: true, isNew: false });
    const body = api.sent[0].body as Record<string, unknown>;
    expect(api.sent[0]).toMatchObject({ method: "PUT", url: `/api/v1/requests/${P}/applications/me` });
    expect(body).toMatchObject({ price: 12500, priceMode: "total", startsOn: null, endsOn: null, durationDays: 10, priceLines: [] });
    for (const gone of ["validDays", "vat", "vatRate", "materials", "costLabour"]) expect(body).not.toHaveProperty(gone);
    const route = repo("backend/api/src/request-routes.ts");
    const d13 = route.slice(route.indexOf("// D13 — file it"), route.indexOf("// D14 — take it back"));
    const declared = [...d13.slice(d13.indexOf("body: {"), d13.indexOf("response: {")).matchAll(/^ {10}(\w+): /gm)].map((m) => m[1]);
    expect(Object.keys(body).every((k) => declared.includes(k))).toBe(true);
  });

  it("re-filing an agreed quote at another price, and milestones that do not add up: refused in the app's sentences", async () => {
    const { apiQuoteEngine } = await import("@/components/offers/apiQuoteEngine");
    const c = { draft: quoteDraftOf(values({ total: 12500 }), null) };
    const messages = dart("data/api/api_messages.dart");
    for (const [reason, words] of [["already_agreed", "تم الاتفاق على السعر، ولا يمكن تغييره"], ["stages_mismatch", "مبالغ المراحل لا تساوي السعر، عدّلها أولًا"], ["round_open", "بانتظار الرد على السعر المقترح: لا يمكن تغيير السعر أو المبالغ الآن"]] as const) {
      api.answers.push(refusal(409, "conflict", reason));
      expect(await apiQuoteEngine.file(PROJECT, "", c.draft, null)).toEqual({ ok: false, message: words });
      expect(messages).toContain(`'${reason}': '${words}',`);
    }
    // The door itself refuses both on a re-file (0489's D13).
    const core = repo("backend/core/src/application-write.ts");
    expect(core).toContain("return { outcome: 'already_agreed' };");
    expect(core).toContain("return { outcome: 'stages_mismatch' };");
  });
});

// The two edges of the start day: today is allowed and yesterday is not, a year from today is allowed and the day after is not,
// both only when this save set or moved the period (quote_form.dart's `compareTo(today) < 0` and `compareTo(quoteDayPlus(today,
// 365)) > 0`, strict both). The cases above hold the refusals one day past each edge; these hold the edges themselves (M7 of
// the review of push #6: `<` to `<=` kept every test green).
describe("the start day's edges (quoteSheetProblem, §14.9)", () => {
  const P = (startsOn: string, changed = true) => quoteSheetProblem(values({ startsOn, endsOn: quoteDayPlus(startsOn, 10) }), TODAY, changed);
  const PAST = "تاريخ البدء مضى، اختر تاريخًا جديدًا";
  const FAR = "تاريخ البدء بعيد، اختر تاريخًا خلال سنة";

  it("a start TODAY is allowed; yesterday's is refused; an unchanged period is never refused for its start", () => {
    expect(P(TODAY)).toBeNull();
    expect(P(quoteDayPlus(TODAY, -1))).toBe(PAST);
    expect(P(quoteDayPlus(TODAY, -1), false)).toBeNull();
    expect(P(TODAY, false)).toBeNull();
  });

  it("a start a year from today is allowed; the day after is refused", () => {
    expect(P(quoteDayPlus(TODAY, 365))).toBeNull();
    expect(P(quoteDayPlus(TODAY, 366))).toBe(FAR);
    expect(P(quoteDayPlus(TODAY, 366), false)).toBeNull();
  });

  it("both edges are the Dart's, strict", () => {
    const form = dart("ui/widgets/quotes/quote_form.dart");
    expect(form).toContain(`if (datesChanged && v.startsOn.compareTo(today) < 0) return '${PAST}';`);
    expect(form).toContain(`if (datesChanged && v.startsOn.compareTo(quoteDayPlus(today, 365)) > 0) return '${FAR}';`);
  });
});

// A draft is kept over the offer as the server last sent it, in every part an edit, a round or a decision moves, and a draft
// whose base is not the offer's now is dropped (quote_draft.dart's `quoteDraftBase`, §14.8). The site's list is the Dart's,
// element for element and in its order, and every element moves the base (M23 of the review of push #6: dropping the status
// kept every test green, and a decision since would have kept a stale draft).
describe("a draft's base is the offer in every part the Dart's quoteDraftBase names", () => {
  /** The Dart's elements, as written, split at the commas that are not inside a bracket. */
  function dartElements(): string[] {
    const src = dart("ui/widgets/quotes/quote_draft.dart");
    const from = src.indexOf("return jsonEncode(<Object?>[") + "return jsonEncode(<Object?>[".length;
    const body = src.slice(from, src.indexOf("\n  ]);", from));
    const out: string[] = [];
    let depth = 0, now = "";
    for (const ch of body) {
      if ("([{".includes(ch)) depth++;
      if (")]}".includes(ch)) depth--;
      if (ch === "," && depth === 0) { out.push(now); now = ""; } else now += ch;
    }
    out.push(now);
    return out.map((e) => e.replace(/\s+/g, " ").trim()).filter((e) => e !== "");
  }

  const stage = { id: "s1", title: "الهدم", amount: 9000.5, durationDays: 3, note: "ملاحظة", endsOn: "2026-12-05" };
  const round = { by: "customer" as const, kind: "counter" as const, price: 34000.25, durationDays: 2, note: "أقل؟", at: "2026-11-20T09:00:00Z" };
  const offer = (): Application & { lostToHire: boolean } => ({
    ...quote(),
    apiId: "01a16810-aaaa-7e4f-8a9b-0c1d2e3f4a5b", date: "2026-11-19T08:00:00Z", status: "approved", lostToHire: true, negotiation: "countered",
    message: "رسالتي", price: 15000.5, filedPrice: 16000.75, durationDays: 10, filedDurationDays: 12, priceMode: "parts",
    priceLines: [{ label: "المصنعية", amount: 9000.5 }], costLabour: 1.5, costMaterials: 2.5, costEquipment: 3.5, costOther: 4.5,
    startsOn: "2026-12-01", endsOn: "2026-12-31", warranty: "سنة", materials: "included", vat: "excluded", vatRate: 15, validDays: 14,
    proposedStages: [stage], rounds: [round],
  });
  const cents = (n: number) => Math.round(n * 100);
  /** What each Dart element is on the site's side, for `offer()`: the Dart's expression text → its value. */
  const SITE = (a: ReturnType<typeof offer>): Record<string, unknown> => ({
    "a.apiId": a.apiId, "a.date": a.date, "a.status.name": a.status, "a.lostToHire": a.lostToHire, "a.negotiation.name": a.negotiation,
    "a.message": a.message, "cents(a.price)": cents(a.price), "cents(a.filedPrice)": cents(a.filedPrice), "a.durationDays": a.durationDays,
    "a.filedDurationDays": a.filedDurationDays, "a.priceMode.name": a.priceMode,
    "<Object?>[for (final QuotePriceLine l in a.priceLines) <Object?>[l.label, cents(l.amount)]]": a.priceLines.map((l) => [l.label, cents(l.amount)]),
    "<int>[cents(a.costLabour), cents(a.costMaterials), cents(a.costEquipment), cents(a.costOther)]":
      [cents(a.costLabour), cents(a.costMaterials), cents(a.costEquipment), cents(a.costOther)],
    "a.startsOn": a.startsOn, "a.endsOn": a.endsOn, "a.warranty": a.warranty, "a.materials.name": a.materials, "a.vat.name": a.vat,
    "cents(a.vatRate)": cents(a.vatRate), "a.validDays": a.validDays,
    "<Object?>[ for (final ProposedStage s in a.proposedStages) <Object?>[s.id, s.title, cents(s.amount), s.durationDays, s.note, s.endsOn], ]":
      a.proposedStages.map((s) => [s.id, s.title, cents(s.amount), s.durationDays, s.note, s.endsOn]),
    "<Object?>[ for (final QuoteRound r in a.rounds) <Object?>[r.by.name, r.kind.name, cents(r.price), r.durationDays, r.note, r.at], ]":
      a.rounds.map((r) => [r.by, r.kind, cents(r.price), r.durationDays, r.note, r.at]),
  });

  it("the site's list is the Dart's, element for element and in its order, both ways", () => {
    const wanted = dartElements();
    const known = SITE(offer());
    // Every element the Dart names is one the site has a value for, and the site has none the Dart does not name.
    expect(Object.keys(known).sort()).toEqual([...wanted].sort());
    expect(JSON.parse(quoteDraftBase(offer()))).toEqual(wanted.map((e) => known[e]));
    expect(wanted).toHaveLength(22);
    expect(quoteDraftBase(null)).toBe("");
  });

  // Each part of the offer, moved: the base is another, so a draft begun over the old one is dropped.
  const MOVES: [string, (a: ReturnType<typeof offer>) => Partial<ReturnType<typeof offer>>][] = [
    ["its address", () => ({ apiId: "01a16810-bbbb-7e4f-8a9b-0c1d2e3f4a5b" })],
    ["its date", () => ({ date: "2026-11-21T08:00:00Z" })],
    ["its status (a decision)", () => ({ status: "rejected" })],
    ["lost to a hire", () => ({ lostToHire: false })],
    ["the negotiation", () => ({ negotiation: "agreed" })],
    ["the message", () => ({ message: "رسالة أخرى" })],
    ["the price", () => ({ price: 15001 })],
    ["the price as filed", () => ({ filedPrice: 16001 })],
    ["the days", () => ({ durationDays: 11 })],
    ["the days as filed", () => ({ filedDurationDays: 13 })],
    ["how it is priced", () => ({ priceMode: "total" })],
    ["a price line", (a) => ({ priceLines: [{ ...a.priceLines[0], amount: 9001 }] })],
    ["the labour line", () => ({ costLabour: 2 })],
    ["the materials line", () => ({ costMaterials: 3 })],
    ["the equipment line", () => ({ costEquipment: 4 })],
    ["the other line", () => ({ costOther: 5 })],
    ["its start", () => ({ startsOn: "2026-12-02" })],
    ["its end", () => ({ endsOn: "2026-12-30" })],
    ["its warranty", () => ({ warranty: "سنتان" })],
    ["materials", () => ({ materials: "excluded" })],
    ["VAT", () => ({ vat: "included" })],
    ["the VAT rate", () => ({ vatRate: 5 })],
    ["the days it is held", () => ({ validDays: 30 })],
    ["a milestone", (a) => ({ proposedStages: [{ ...a.proposedStages[0], title: "التشطيب" }] })],
    ["a round", (a) => ({ rounds: [{ ...a.rounds[0], price: 33000 }] })],
  ];

  it("each part of the offer moves the base", () => {
    const was = quoteDraftBase(offer());
    for (const [name, move] of MOVES) expect(quoteDraftBase({ ...offer(), ...move(offer()) }), name).not.toBe(was);
    // ...and a fresh read of the same offer does not (server copy against server copy).
    expect(quoteDraftBase(offer())).toBe(was);
  });
});

describe("the offer's message is held to D13's limit in code points (0512, offrw B1)", () => {
  const points = (text: string): number => Array.from(text).length;
  /** `text` with `put` typed after its `n`th code point. */
  const at = (text: string, n: number, put: string): string => Array.from(text).slice(0, n).join("") + put + Array.from(text).slice(n).join("");
  // What a reader sees as one letter, in the code points that make it: an emoji (2 UTF-16 units, 1 code point), a letter with two
  // marks on it (3 code points), a family (5 code points, joined), a plain letter.
  const EMOJI = "\u{1F600}", MARKED = "\u0628\u064E\u0651", FAMILY = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}", PLAIN = "\u0633";

  /** The door's own check of the message, as D13's route declares it (its `maxLength`, read from the route) run by Fastify's own
   *  Ajv compiler from the API's packages, with the server's options (server.ts: `removeAdditional: false`). */
  function door(): (text: string) => boolean {
    const routes = repo("backend/api/src/request-routes.ts");
    const put = routes.slice(routes.indexOf("app.put('/api/v1/requests/:id/applications/me'"), routes.indexOf("app.delete('/api/v1/requests/:id/applications/me'"));
    const limit = /message: \{ type: 'string', maxLength: (\d+) \}/.exec(put)?.[1];
    expect(limit, "D13's message limit, in the route").toBeDefined();
    const factory = createRequire(join(ROOT, "backend/api/package.json"))("@fastify/ajv-compiler")();
    const compile = factory({}, { customOptions: { removeAdditional: false }, plugins: [] });
    return compile({ schema: { type: "string", maxLength: Number(limit) }, method: "PUT", url: "/applications/me", httpPart: "body" }) as (text: string) => boolean;
  }

  it("500: the site's number, the app's field's, the standing message's and the door's, each read from its file", () => {
    expect(MAX_QUOTE_MESSAGE).toBe(500);
    const form = dart("ui/widgets/quotes/quote_form.dart");
    const field = form.slice(form.indexOf("key: const ValueKey<String>('quote-message')"));
    expect(field.slice(0, field.indexOf("maxLines")), "the app's message field").toContain("maxLength: 500,");
    expect(dart("logic/favourites/bid_defaults.dart")).toContain("static const int maxMessageLength = 500;");
    const routes = repo("backend/api/src/request-routes.ts");
    const put = routes.slice(routes.indexOf("app.put('/api/v1/requests/:id/applications/me'"), routes.indexOf("app.delete('/api/v1/requests/:id/applications/me'"));
    expect(put).toContain("message: { type: 'string', maxLength: 500 },");
  });

  it("the door counts code points: 500 emoji (1000 UTF-16 units) pass, 501 do not; a marked letter is three", () => {
    const accepts = door();
    expect(accepts(EMOJI.repeat(500))).toBe(true);
    expect(accepts(EMOJI.repeat(501))).toBe(false);
    expect(accepts(MARKED.repeat(166))).toBe(true);
    expect(accepts(MARKED.repeat(167))).toBe(false);
    // CONTROL: in UTF-16 units the same 500 emoji are 1000, so a `.length` of 500 is not the door's rule.
    expect(EMOJI.repeat(500).length).toBe(1000);
  });

  it("what the box keeps is what the door accepts, to the code point: emoji, marked letters, a family, plain letters", () => {
    const accepts = door();
    const cases: Array<[string, string, number]> = [
      // [the unit, what a paste of 900 of them leaves, its length in code points]
      [PLAIN, PLAIN.repeat(500), 500],
      // The browser's `maxLength` counted 500 UTF-16 units, so it stopped at 250 of these; the door takes 500.
      [EMOJI, EMOJI.repeat(500), 500],
      // A letter with its marks is never cut inside: 166 of them are 498 code points, the 167th would make 501.
      [MARKED, MARKED.repeat(166), 498],
      // A family joined with two ZWJ is one character of five code points: a hundred of them are 500, the 101st is not kept half.
      [FAMILY, FAMILY.repeat(100), 500],
    ];
    for (const [unit, kept, n] of cases) {
      const got = quoteMessageTyped("", unit.repeat(900));
      expect(got === kept, JSON.stringify(unit)).toBe(true);
      expect(points(got)).toBe(n);
      expect(accepts(got), JSON.stringify(unit)).toBe(true);
      // The next whole character would have been refused: the box stops where the door does, not before it.
      expect(accepts(got + unit), JSON.stringify(unit)).toBe(false);
    }
  });

  it("a message at or under the limit passes whole, however it is made; one over is cut to the limit, whole characters only", () => {
    for (const unit of [PLAIN, EMOJI, MARKED, FAMILY]) {
      const under = unit.repeat(Math.floor(MAX_QUOTE_MESSAGE / points(unit)));
      expect(quoteMessageTyped("", under)).toBe(under);
    }
    expect(quoteMessageTyped("", "")).toBe("");
    expect(quoteMessageTyped("abc", "abcd")).toBe("abcd");
    // 499 plain letters and a family: the family would be the 504th point and is left out whole, not kept as its first member.
    const typed = PLAIN.repeat(499) + FAMILY;
    expect(quoteMessageTyped(PLAIN.repeat(499), typed)).toBe(PLAIN.repeat(499));
    // 500 plain letters, then a letter typed: nothing is added.
    expect(quoteMessageTyped(PLAIN.repeat(500), PLAIN.repeat(501))).toBe(PLAIN.repeat(500));
  });

  it("an older offer's message of up to the column's 1000 is not cut by a delete or an edit that does not grow it; a keystroke that grows it adds nothing", () => {
    const old = PLAIN.repeat(700);
    // A delete of one (699), a replacement of the same size (700), and the same text, all whole.
    expect(quoteMessageTyped(old, PLAIN.repeat(699))).toBe(PLAIN.repeat(699));
    expect(quoteMessageTyped(old, "\u0634" + PLAIN.repeat(699))).toBe("\u0634" + PLAIN.repeat(699));
    expect(quoteMessageTyped(old, old)).toBe(old);
    // A letter added to it (701) stops at what it had: the browser's `maxLength` does the same on a field already over.
    expect(quoteMessageTyped(old, old + PLAIN)).toBe(old);
    // A paste that grows it (750) is held at the 700 it had.
    expect(quoteMessageTyped(old, PLAIN.repeat(750))).toBe(PLAIN.repeat(700));
    // Counted in code points, not units: an older message of 700 emoji (1400 units) takes no 701st.
    expect(quoteMessageTyped(EMOJI.repeat(700), EMOJI.repeat(701))).toBe(EMOJI.repeat(700));
    expect(quoteMessageTyped(EMOJI.repeat(700), EMOJI.repeat(699))).toBe(EMOJI.repeat(699));
    // Deleted back under the limit, the box is the ordinary one again.
    expect(quoteMessageTyped(PLAIN.repeat(600), PLAIN.repeat(500))).toBe(PLAIN.repeat(500));
    expect(quoteMessageTyped(PLAIN.repeat(500), PLAIN.repeat(501))).toBe(PLAIN.repeat(500));
  });

  it("a box already full takes no letter, in the middle, at either end or pasted: the text is kept as it was (the app's formatter keeps the old value), at 500 and over it", () => {
    // 500 code points ending in «ت»: a letter typed after the 250th used to go in and the last letter go out.
    const full = PLAIN.repeat(250) + "\u0628".repeat(249) + "\u062A";
    expect(points(full)).toBe(500);
    for (const typed of [at(full, 250, "\u0635"), at(full, 0, "\u0635"), at(full, 500, "\u0635"), at(full, 499, "\u0635"),
      // a paste in the middle, at the front, and a replacement that makes it longer
      at(full, 100, PLAIN.repeat(30)), at(full, 0, PLAIN.repeat(30)), Array.from(full).slice(0, 99).join("") + PLAIN.repeat(5) + Array.from(full).slice(100).join("")]) {
      expect(quoteMessageTyped(full, typed) === full, `${points(typed)} code points typed over a full box`).toBe(true);
    }
    // An older message over the limit takes nothing either, and keeps its last letter.
    const old = PLAIN.repeat(400) + "\u0628".repeat(299) + "\u062A";
    expect(points(old)).toBe(700);
    for (const typed of [at(old, 350, "\u0635"), at(old, 700, "\u0635"), at(old, 0, "\u0635"), at(old, 200, PLAIN.repeat(40))]) {
      expect(quoteMessageTyped(old, typed) === old, `${points(typed)} code points typed over an older message`).toBe(true);
    }
    // A full box of emoji (1000 units), a letter inside it: the same, counted in code points.
    expect(quoteMessageTyped(EMOJI.repeat(500), at(EMOJI.repeat(500), 250, "\u0635")) === EMOJI.repeat(500)).toBe(true);
  });

  it("what a full box still takes: a delete anywhere, a replacement of the same size, the same text; and a box one short takes its one letter in the middle", () => {
    const full = PLAIN.repeat(250) + "\u0628".repeat(249) + "\u062A";
    const chars = Array.from(full);
    const without = (n: number) => [...chars.slice(0, n), ...chars.slice(n + 1)].join("");
    for (const n of [0, 250, 499]) expect(quoteMessageTyped(full, without(n)) === without(n), `a delete at ${n}`).toBe(true);
    // A delete of a hundred, a select-all and a short paste over it.
    expect(quoteMessageTyped(full, chars.slice(100).join("")) === chars.slice(100).join("")).toBe(true);
    expect(quoteMessageTyped(full, "\u0635")).toBe("\u0635");
    // A letter swapped for another keeps the size: let through, in the middle too.
    const swapped = [...chars.slice(0, 250), "\u0635", ...chars.slice(251)].join("");
    expect(quoteMessageTyped(full, swapped) === swapped).toBe(true);
    expect(quoteMessageTyped(full, full)).toBe(full);
    // Counted in code points: an older message of emoji loses one in the middle and keeps the rest; a 301st emoji on 300 is taken.
    const old = EMOJI.repeat(700);
    expect(quoteMessageTyped(old, EMOJI.repeat(699)) === EMOJI.repeat(699)).toBe(true);
    expect(quoteMessageTyped(EMOJI.repeat(300), EMOJI.repeat(301)) === EMOJI.repeat(301)).toBe(true);
    // One short of the limit: the letter typed in the middle goes in (500), and a paste past 500 is cut, as the app's truncate does.
    const short = chars.slice(0, 499).join("");
    expect(quoteMessageTyped(short, at(short, 250, "\u0635")) === at(short, 250, "\u0635")).toBe(true);
    const pasted = chars.slice(0, 100).join("") + PLAIN.repeat(30) + chars.slice(100, 499).join("");
    expect(quoteMessageTyped(short, pasted) === Array.from(pasted).slice(0, 500).join("")).toBe(true);
  });

  // The review of round 17's B1 (R2-L2): the cases above hold the full-box rule with letters of ONE UTF-16 unit and ONE code point, so a rule that counted the
  // growth in UTF-16 units (`typed.length > before.length`) passed every one of them. These swap what the box holds for something that is the same size in one
  // unit and a different size in the other: an emoji (2 units, 1 code point), a letter with two marks (3 code points, 3 units), a joined family (5 code points, 8 units).
  it("a full box takes a swap that keeps its code points whatever the UTF-16 units, and refuses one that adds a code point even when the units stay the same", () => {
    const swap = (list: string[], n: number, count: number, put: string) => [...list.slice(0, n), put, ...list.slice(n + count)].join("");
    const chars = Array.from(PLAIN.repeat(250) + "\u0628".repeat(249) + "\u062A");
    const full = chars.join("");
    // A letter swapped for an emoji: the same 500 code points, one more UTF-16 unit. Let through.
    const emojiIn = swap(chars, 250, 1, EMOJI);
    expect([points(emojiIn), emojiIn.length - full.length]).toEqual([500, 1]);
    expect(quoteMessageTyped(full, emojiIn) === emojiIn).toBe(true);
    // An emoji swapped for two letters, in a box of 499 letters and the emoji: one more code point, the SAME units (2 for 2). Refused.
    const box = swap(chars.slice(0, 499), 250, 0, EMOJI);
    const twoLetters = swap(chars.slice(0, 499), 250, 0, "\u0635\u0635");
    expect([points(box), points(twoLetters), box.length, twoLetters.length]).toEqual([500, 501, 501, 501]);
    expect(quoteMessageTyped(box, twoLetters) === box).toBe(true);
    // The same box takes the emoji swapped for ONE letter (one fewer code point) and for another emoji (the same size).
    expect(quoteMessageTyped(box, swap(chars.slice(0, 499), 250, 0, "\u0635")) === swap(chars.slice(0, 499), 250, 0, "\u0635")).toBe(true);
    expect(quoteMessageTyped(box, box.replace(EMOJI, "\u{1F601}")) === box.replace(EMOJI, "\u{1F601}")).toBe(true);
    // Letters with their marks: 166 of them and two plain letters make 500. One more marked letter (3 code points) in the middle or at the end is refused; a marked
    // letter swapped for three plain ones keeps the size and is let through, for four it is one over and refused, for one it is two under and let through.
    const marked = Array.from(MARKED.repeat(166) + PLAIN.repeat(2));
    const markedBox = marked.join("");
    expect(points(markedBox)).toBe(500);
    expect(quoteMessageTyped(markedBox, at(markedBox, 249, MARKED)) === markedBox).toBe(true);
    expect(quoteMessageTyped(markedBox, markedBox + MARKED) === markedBox).toBe(true);
    const threeFor = swap(marked, 0, 3, PLAIN.repeat(3));
    expect(quoteMessageTyped(markedBox, threeFor) === threeFor).toBe(true);
    expect(quoteMessageTyped(markedBox, swap(marked, 0, 3, PLAIN.repeat(4))) === markedBox).toBe(true);
    expect(quoteMessageTyped(markedBox, swap(marked, 0, 3, PLAIN)) === swap(marked, 0, 3, PLAIN)).toBe(true);
    // A box of a hundred joined families (500 code points, 800 units): a letter anywhere is refused; a family swapped for five letters is let through, for six it is refused.
    const families = FAMILY.repeat(100);
    expect([points(families), families.length]).toEqual([500, 800]);
    expect(quoteMessageTyped(families, at(families, 250, PLAIN)) === families).toBe(true);
    expect(quoteMessageTyped(families, families + PLAIN) === families).toBe(true);
    const five = families.replace(FAMILY, PLAIN.repeat(5));
    expect(quoteMessageTyped(families, five) === five).toBe(true);
    expect(quoteMessageTyped(families, families.replace(FAMILY, PLAIN.repeat(6))) === families).toBe(true);
  });

  it("where the caret goes when the box refused the change: back where it was before the keystroke; a cut paste clamps it; a change taken whole moves nothing (the app's formatter keeps the old value and its caret)", () => {
    const full = PLAIN.repeat(250) + "\u0628".repeat(249) + "\u062A";
    const typedAt = (text: string, n: number, put: string) => ({ typed: at(text, n, put), caret: n + put.length });
    const kept = (before: string, t: { typed: string; caret: number }) => quoteCaretKept(before, t.typed, quoteMessageTyped(before, t.typed), t.caret);
    // A letter typed after the 250th, at the start, at the end, and a paste of 30 after the 100th: the caret as it was before the keystroke.
    expect(kept(full, typedAt(full, 250, "\u0635"))).toBe(250);
    expect(kept(full, typedAt(full, 0, "\u0635"))).toBe(0);
    expect(kept(full, typedAt(full, 500, "\u0635"))).toBe(500);
    expect(kept(full, typedAt(full, 100, PLAIN.repeat(30)))).toBe(100);
    // An older message of 700, the same; and emoji (two UTF-16 units each): the DOM's own offsets, in units.
    const old = PLAIN.repeat(400) + "\u0628".repeat(299) + "\u062A";
    expect(kept(old, typedAt(old, 350, "\u0635"))).toBe(350);
    const emoji = EMOJI.repeat(500);
    expect(quoteCaretKept(emoji, emoji.slice(0, 500) + "\u0635" + emoji.slice(500), emoji, 501)).toBe(500);
    // Taken whole (a delete, a swap, a change under the limit): the browser's caret is the right one, nothing to restore.
    const shorter = full.slice(0, 250) + full.slice(251);
    expect(quoteCaretKept(full, shorter, quoteMessageTyped(full, shorter), 250)).toBeNull();
    expect(quoteCaretKept("abc", "abcd", quoteMessageTyped("abc", "abcd"), 4)).toBeNull();
    // A paste on a box one short, cut at 500: the caret stays where the browser put it unless that is past the cut.
    const short = Array.from(full).slice(0, 499).join("");
    expect(kept(short, typedAt(short, 100, PLAIN.repeat(10)))).toBe(110);
    expect(kept(short, typedAt(short, 499, PLAIN.repeat(10)))).toBe(500);
    // No caret known (a change event that carries none): nothing to restore.
    expect(quoteCaretKept(full, at(full, 250, "\u0635"), full, null)).toBeNull();
    // It never leaves the text it is put in.
    expect(quoteCaretKept(full, at(full, 250, "\u0635"), full, 0)).toBe(0);
    expect(quoteCaretKept(full, at(full, 250, "\u0635"), full, 9999)).toBe(500);
  });

  it("the count is over the limit strictly, in code points: 500 of any kind is not, 501 is; emoji at 1000 UTF-16 units are not over (L1)", () => {
    for (const unit of [PLAIN, EMOJI]) {
      expect(quoteMessageTooLong(unit.repeat(500)), `500 of ${JSON.stringify(unit)}`).toBe(false);
      expect(quoteMessageTooLong(unit.repeat(501)), `501 of ${JSON.stringify(unit)}`).toBe(true);
    }
    expect(quoteMessageTooLong(EMOJI.repeat(300))).toBe(false);
    expect([quoteMessageTooLong(MARKED.repeat(166)), quoteMessageTooLong(MARKED.repeat(167)), quoteMessageTooLong("")]).toEqual([false, true, false]);
  });

  it("the app's field draws the count grey and leaves the over-limit red to Flutter's own error counter: its lines, held (L1)", () => {
    const form = dart("ui/widgets/quotes/quote_form.dart");
    const start = form.indexOf("  Widget _textField({");
    expect(start, "the app's message field helper").toBeGreaterThan(0);
    const field = form.slice(start, form.indexOf("\n  }\n", start));
    // `maxLength` on a TextField: while the text is over it (`characters.length > maxLength`, material/text_field.dart `_hasIntrinsicError`)
    // Flutter replaces `counterStyle` with its error counter, `colorScheme.error` on the body-small style. The SDK is not in the repo,
    // so what is held is that the app does nothing to prevent it: it keeps the grey `counterStyle` and `maxLength`, and hides or
    // overrides no counter and no error style, and its theme's scheme is seeded with no error colour of its own.
    expect(field).toContain("maxLength: maxLength,");
    expect(field).toContain("counterStyle: TextStyle(fontSize: 10.r, color: Colors.black38),");
    for (const word of ["buildCounter", "counterText", "counter:", "errorStyle", "errorText", "errorBorder"]) expect(field, word).not.toContain(word);
    const main = dart("main.dart");
    const scheme = /colorScheme: ColorScheme\.fromSeed\([^)]*\)/.exec(main)?.[0] ?? "";
    expect(scheme, "the theme's colour scheme").toContain("seedColor: MyStyles.c2,");
    expect(scheme).not.toContain("error");
    // The red the app's other offer counter wears (the price talk's note, `_errorRed`) is the one the site's counters wear: #B3261E.
    expect(dart("ui/widgets/quotes/price_talk_sheets.dart")).toContain("const Color _errorRed = Color(0xFFB3261E);");
  });
});
