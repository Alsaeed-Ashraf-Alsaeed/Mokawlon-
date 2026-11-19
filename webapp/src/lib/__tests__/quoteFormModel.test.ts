// منصة مقاولون — the contractor's quote sheet as rules (components/quote/quoteSheetModel.ts), held to the app's
// quote_form.dart and to applications_section.dart's _openApplySheet: every word, the totals and days filled for the
// contractor (969f2cee, 08bc3eff), no tax and no validity window asked or filed (36c9ebfd, 6ebdb435), the send's checks
// in the app's order and sentences, and the body D13 is sent, through the build's engine as a browser sends it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MATERIALS_CHOICES,
  MATERIALS_CHOICE_LABEL,
  QUOTE_SENT_HOLD_MS,
  SHEET,
  SHEET_PROBLEM,
  addStage,
  breakdownLine,
  checkQuote,
  editStage,
  fieldsFor,
  linesTotal,
  pickStaged,
  removeStage,
  setStages,
  stagesDays,
  stagesLine,
  stagesTotal,
  typeLine,
  type QuoteFields,
} from "@/components/quote/quoteSheetModel";
import { BAR, myOfferHref, notPicked, quoteStanding } from "@/components/quote/myQuoteStanding";
import { applicationFromJson, type Application, type ProposedStage } from "@/lib/models/application";

const ROOT = join(__dirname, "../../../..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const repo = (p: string) => readFileSync(join(ROOT, p), "utf8");

const st = (id: string, amount: number, durationDays: number, title = "مرحلة"): ProposedStage => ({ id, title, amount, durationDays, note: "" });
const blank = (extra: Partial<QuoteFields> = {}): QuoteFields => ({
  message: "", price: "", duration: "", materials: "unspecified", labour: "", materialsCost: "", equipment: "", other: "", stages: [], ...extra,
});
const quote = (extra: Record<string, unknown> = {}): Application =>
  applicationFromJson({ message: "نستطيع البدء خلال أسبوع", status: "pending", price: 15000, durationDays: 10, validDays: 14, materials: "included", vat: "excluded", vatRate: 15, ...extra });

describe("the words are the app's (quote_form.dart, applications_section.dart)", () => {
  it("every word of the sheet, quoted as the Dart writes it", () => {
    const form = dart("ui/widgets/quotes/quote_form.dart");
    const words = [
      SHEET.titleNew, SHEET.titleEdit, SHEET.close, SHEET.intro, SHEET.priceSection, SHEET.termsSection, SHEET.costSection,
      SHEET.costNote, SHEET.shapeSection, SHEET.messageSection, SHEET.totalLabel, SHEET.priceHint, SHEET.priceCaption,
      SHEET.daysLabel, SHEET.daysHint, SHEET.materialsLabel, SHEET.labour, SHEET.materialsCost, SHEET.equipment, SHEET.other,
      SHEET.lumpSum, SHEET.staged, SHEET.wholeLabel, SHEET.wholeHint, SHEET.wholeCaption, SHEET.stageTitleHint,
      SHEET.stageAmountHint, SHEET.stageDaysHint, SHEET.stageNoteHint, SHEET.addStage, SHEET.stagedTotalEmpty,
      SHEET.stagedTotalCaption, SHEET.stagedDaysEmpty, SHEET.stagedDaysCaption, SHEET.messageHint, SHEET.riyal, SHEET.day,
      SHEET.send, SHEET.sent,
    ];
    for (const w of words) expect(form, w).toContain(`'${w}'`);
    expect(form).toContain("isEditing ? 'تعديل عرضك' : 'تقديم عرض سعر'");
    expect(form).toContain("Text('المرحلة ${i + 1}'");
    expect(form).toContain("if (total > 0) 'المجموع ${formatRiyals(total)}',");
    expect(form).toContain("if (days > 0) '$days يوم',");
    expect(form).toContain("].join(' · '),");
    expect(form).toContain("const Duration kQuoteSentHold = Duration(milliseconds: 1300);");
    expect(QUOTE_SENT_HOLD_MS).toBe(1300);
    // The caps the fields take.
    expect(form).toMatch(/maxLines: 4,\s+maxLength: 500,/);
    expect(form).toContain("maxLength: ProposedStage.maxTitleLength,");
    expect(form).toContain("maxLength: ProposedStage.maxNoteLength,");
  });

  it("the send's sentences, in _openApplySheet", () => {
    const sheet = dart("ui/widgets/applications_section.dart");
    for (const w of Object.values(SHEET_PROBLEM)) expect(sheet, w).toContain(`'${w}'`);
    expect(sheet).toContain("if (text.length < 10) {");
    expect(sheet).toContain("const SnackBar(content: Text('تم إرسال عرضك للعميل'))");
    expect(SHEET.told).toBe("تم إرسال عرضك للعميل");
  });

  it("the materials answers in the enum's order and its `label` words", () => {
    const model = dart("data/models/service_application_model.dart");
    expect(model).toMatch(/enum QuoteMaterials \{\s+unspecified,\s+included,\s+excluded;/);
    expect(MATERIALS_CHOICES).toEqual(["unspecified", "included", "excluded"]);
    const label = model.slice(model.indexOf("enum QuoteMaterials"), model.indexOf("String get shortLabel"));
    for (const m of MATERIALS_CHOICES) expect(label).toContain(`return '${MATERIALS_CHOICE_LABEL[m]}';`);
    expect(dart("ui/widgets/quotes/quote_form.dart")).toContain("options: QuoteMaterials.values,");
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

  it("nothing about tax or validity is asked: the Dart sheet carries neither", () => {
    const form = dart("ui/widgets/quotes/quote_form.dart");
    for (const gone of ["الضريبة", "سريان", "ساري", "validity", "onVatChanged"]) expect(form, gone).not.toContain(gone);
    for (const w of Object.values(SHEET)) expect(w).not.toMatch(/ضريبة|سريان|ساري|صالح/);
    const sheet = dart("ui/widgets/applications_section.dart");
    expect(sheet).toContain("_vat = _mine?.vat ?? QuoteVat.unspecified;");
    expect(sheet).not.toContain("validDays:");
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

describe("the sheet opens on what was sent, or on the standing answers", () => {
  it("an edit: every term as filed, numbers rounded, nothing from the defaults", () => {
    const f = fieldsFor(quote({ price: 15000.4, costLabour: 9000, costMaterials: 6000, proposedStages: [{ id: "p1", title: "الهدم", amount: 5000, durationDays: 3 }] }), { message: "رسالتي الافتراضية للعملاء", materials: "excluded" });
    expect(f).toMatchObject({ message: "نستطيع البدء خلال أسبوع", price: "15000", duration: "10", materials: "included", labour: "9000", materialsCost: "6000", equipment: "", other: "" });
    expect(f.stages).toEqual([{ id: "p1", title: "الهدم", amount: 5000, durationDays: 3, note: "" }]);
  });
  it("a new one: the defaults' message and materials, the rest empty", () => {
    expect(fieldsFor(null, { message: "رسالتي الافتراضية للعملاء", materials: "excluded" })).toEqual(blank({ message: "رسالتي الافتراضية للعملاء", materials: "excluded" }));
    // An unpriced edit opens with no price (an empty price is «after a site visit», never 0).
    expect(fieldsFor(quote({ price: 0, durationDays: 0 }), { message: "", materials: "unspecified" })).toMatchObject({ price: "", duration: "" });
  });
});

describe("the total is filled for the contractor (969f2cee, 08bc3eff)", () => {
  it("a cost line typed fills the total with the lines' sum; lines cleared leave a hand-typed price alone", () => {
    let f = typeLine(blank({ price: "999" }), "labour", "600000");
    expect(f.price).toBe("600000");
    f = typeLine(f, "materialsCost", "٣١٠٠٠٠");
    expect([f.materialsCost, f.price]).toEqual(["310000", "910000"]);
    f = { ...f, price: "950000" };
    expect(typeLine(f, "other", "")).toMatchObject({ price: "910000" });
    const cleared = typeLine(typeLine(blank({ labour: "5", price: "5" }), "labour", ""), "labour", "");
    expect(cleared.price).toBe("5");
    expect(linesTotal(blank({ labour: "1", materialsCost: "2", equipment: "3", other: "4" }))).toBe(10);
  });
  it("a staged bid's total is its milestones', so the lines leave it alone", () => {
    const f = typeLine(setStages(blank(), [st("p1", 5000, 3)]), "labour", "7000");
    expect([f.labour, f.price]).toEqual(["7000", "5000"]);
  });
  it("every change to the milestones syncs the total and «مدة التنفيذ» to their sums: added, edited, removed", () => {
    let f = setStages(blank(), [st("p1", 5000, 3)]);
    expect([f.price, f.duration]).toEqual(["5000", "3"]);
    f = addStage(f);
    expect(f.stages.map((s) => s.id)).toEqual(["p1", "p2"]);
    expect([f.price, f.duration]).toEqual(["5000", "3"]);
    f = editStage(f, 1, { amount: "12000", durationDays: "١٠" });
    expect([f.price, f.duration, stagesTotal(f.stages), stagesDays(f.stages)]).toEqual(["17000", "13", 17000, 13]);
    f = editStage(f, 0, { title: "الهدم", note: "مع الترحيل" });
    expect(f.stages[0]).toMatchObject({ title: "الهدم", note: "مع الترحيل", amount: 5000 });
    f = removeStage(f, 0);
    expect([f.price, f.duration, f.stages.map((s) => s.id)]).toEqual(["12000", "10", ["p2"]]);
    // The last one stays (the toggle is how a staged bid becomes a lump sum); milestones whose sums are 0 clear both.
    expect(removeStage(f, 0)).toBe(f);
    expect(editStage(f, 0, { amount: "", durationDays: "" })).toMatchObject({ price: "", duration: "" });
    // A new id is minted past the largest in use, never from the count.
    const three = addStage(addStage(setStages(blank(), [st("p1", 1, 1)])));
    expect(addStage(removeStage(three, 1)).stages.map((s) => s.id)).toEqual(["p1", "p3", "p4"]);
  });
  it("«عرض على مراحل» carries the typed price and days into the first milestone; back keeps the sums; the picked answer does nothing", () => {
    const lump = blank({ price: "40000", duration: "20" });
    const staged = pickStaged(lump, true);
    expect(staged.stages).toEqual([{ id: "p1", title: "", amount: 40000, durationDays: 20, note: "" }]);
    expect(pickStaged(staged, true)).toBe(staged);
    const typed = editStage(addStage(staged), 1, { amount: "5000", durationDays: "4" });
    const back = pickStaged(typed, false);
    expect(back).toMatchObject({ stages: [], price: "45000", duration: "24" });
    expect(pickStaged(lump, false)).toBe(lump);
    // A typed price past the cap is not carried (the milestone would be refused); none typed, an empty first one.
    expect(pickStaged(blank({ price: "999999999", duration: "4000" }), true).stages[0]).toMatchObject({ amount: 0, durationDays: 0 });
  });
  it("the milestones' line: «المجموع X ريال · N يوم», each half only when there is one; up to twelve", () => {
    expect(stagesLine([st("p1", 30000, 0), st("p2", 0, 14)])).toBe("المجموع 30,000 ريال · 14 يوم");
    expect(stagesLine([st("p1", 0, 5)])).toBe("5 يوم");
    expect(stagesLine([st("p1", 0, 0)])).toBe("");
    let f = setStages(blank(), [st("p1", 1, 1)]);
    for (let i = 0; i < 15; i++) f = addStage(f);
    expect(f.stages).toHaveLength(12);
  });
  it("the lines' line under them: the sum, red with the stated price when the two disagree by more than a riyal", () => {
    expect(breakdownLine(blank({ price: "950" }))).toBeNull();
    expect(breakdownLine(blank({ labour: "951", price: "950" }))).toEqual({ text: "مجموع البنود 951 ريال", disagrees: false });
    expect(breakdownLine(blank({ labour: "952", price: "950" }))).toEqual({ text: "مجموع البنود 952 ريال، والمبلغ المعلن 950 ريال", disagrees: true });
    expect(breakdownLine(blank({ labour: "600000", materialsCost: "310000", price: "950000" }))?.text).toBe("مجموع البنود 910,000 ريال، والمبلغ المعلن 950,000 ريال");
  });
});

describe("the send's checks, in the app's order", () => {
  const ok = (f: QuoteFields, mine: Application | null = null) => {
    const c = checkQuote(f, mine);
    if (!c.ok) throw new Error(c.problem);
    return c;
  };
  const words = "نستطيع البدء خلال أسبوع";
  it("each refusal in its sentence, the message first", () => {
    expect(checkQuote(blank({ message: "  قصيرة   ", price: "x" }), null)).toEqual({ ok: false, problem: "اكتب رسالة أوضح للعميل" });
    expect(checkQuote(blank({ message: words, stages: [st("p1", 5, 1, " ")] }), null)).toEqual({ ok: false, problem: "اكتب اسمًا لكل مرحلة في عرضك" });
    expect(checkQuote(blank({ message: words, price: "1000000001" }), null)).toEqual({ ok: false, problem: "اكتب سعرًا صحيحًا بالأرقام" });
    expect(checkQuote(blank({ message: words, stages: [st("p1", 60000000, 1), st("p2", 60000000, 1)] }), null)).toEqual({ ok: false, problem: "مجموع أسعار المراحل أكبر من الحد المسموح" });
    expect(checkQuote(blank({ message: words, duration: "3651" }), null)).toEqual({ ok: false, problem: "اكتب مدة صحيحة بالأيام" });
    expect(checkQuote(blank({ message: words, stages: [st("p1", 1, 2000), st("p2", 1, 2000)] }), null)).toEqual({ ok: false, problem: "مجموع أيام المراحل أكبر من الحد المسموح" });
    expect(checkQuote(blank({ message: words, other: "100000001" }), null)).toEqual({ ok: false, problem: "اكتب بنود التكلفة بالأرقام" });
  });
  it("an empty price is «after a site visit»: filed as 0, never refused", () => {
    expect(ok(blank({ message: words })).draft).toMatchObject({ price: 0, durationDays: 0 });
  });
  it("a staged bid files its milestones' sums, never the fields — an edit opened on an older price cannot send two totals", () => {
    const c = ok(blank({ message: words, price: "1", duration: "1", stages: [st("p1", 5000, 3, "الهدم"), st("p2", 10000, 7, "التمديدات")] }));
    expect(c.draft).toMatchObject({ price: 15000, durationDays: 10 });
    expect(c.draft.proposedStages.map((s) => s.id)).toEqual(["p1", "p2"]);
  });
  it("no validity window and no tax: validDays 0 whatever the offer carried; vat the stored answer on an edit, «unspecified» on a new one", () => {
    const edit = ok(blank({ message: words, price: "12500" }), quote({ validDays: 14, vat: "excluded" }));
    expect(edit.draft).toMatchObject({ validDays: 0, vat: "excluded" });
    const fresh = ok(blank({ message: words, price: "12500" }));
    expect(fresh.draft).toMatchObject({ validDays: 0, vat: "unspecified" });
    expect(Object.keys(fresh.draft).sort()).toEqual(["costEquipment", "costLabour", "costMaterials", "costOther", "durationDays", "materials", "message", "price", "proposedStages", "validDays", "vat"]);
  });
  it("the terms as the cubit files them: the message trimmed, the lines and the materials as typed", () => {
    const c = ok(blank({ message: `  ${words}  `, price: "950000", duration: "30", materials: "excluded", labour: "600000", materialsCost: "310000" }));
    expect(c.draft).toMatchObject({ message: words, price: 950000, durationDays: 30, materials: "excluded", costLabour: 600000, costMaterials: 310000, costEquipment: 0, costOther: 0 });
    // Lines that disagree with the price are asked about, not refused.
    expect([c.asks, c.parts, c.price]).toEqual([true, 910000, 950000]);
    expect(ok(blank({ message: words, price: "950000", labour: "949999" })).asks).toBe(false);
    expect(ok(blank({ message: words, labour: "910000" })).asks).toBe(false);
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

  it("an edit of a quote filed with fourteen days and VAT excluded: validDays 0, vat kept, vatRate 0, the keys the route declares", async () => {
    const { apiQuoteEngine } = await import("@/components/offers/apiQuoteEngine");
    const c = checkQuote(blank({ message: "نستطيع البدء خلال أسبوع", price: "12500", stages: [] }), quote({ validDays: 14, vat: "excluded", vatRate: 15 }));
    if (!c.ok) throw new Error(c.problem);
    api.answers.push({ status: 200, body: { id: "q1", isNew: false, status: "pending" } }, refusal(500, "internal"));
    expect(await apiQuoteEngine.file(PROJECT, "", c.draft, null)).toMatchObject({ ok: true, isNew: false });
    const body = api.sent[0].body as Record<string, unknown>;
    expect(api.sent[0]).toMatchObject({ method: "PUT", url: `/api/v1/requests/${P}/applications/me` });
    expect(body).toMatchObject({ validDays: 0, vat: "excluded", vatRate: 0, price: 12500 });
    const route = repo("backend/api/src/request-routes.ts");
    const d13 = route.slice(route.indexOf("// D13 — file it"), route.indexOf("// D14 — take it back"));
    const declared = [...d13.slice(d13.indexOf("body: {"), d13.indexOf("response: {")).matchAll(/^ {10}(\w+): /gm)].map((m) => m[1]);
    expect(Object.keys(body).sort()).toEqual([...declared].sort());
  });

  it("re-filing an agreed quote at another price, and milestones that do not add up: refused in the app's sentences", async () => {
    const { apiQuoteEngine } = await import("@/components/offers/apiQuoteEngine");
    const c = checkQuote(blank({ message: "نستطيع البدء خلال أسبوع", price: "12500" }), null);
    if (!c.ok) throw new Error(c.problem);
    const messages = dart("data/api/api_messages.dart");
    for (const [reason, words] of [["already_agreed", "تم الاتفاق على السعر، ولا يمكن تغييره"], ["stages_mismatch", "مبالغ المراحل لا تساوي السعر، عدّلها أولًا"]] as const) {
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
