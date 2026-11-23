// منصة مقاولون — «انشر مشروعك» names every problem on its field (the app's 0e727bc7, request_draft_rules.dart): the
// sentences and the bounds held to the Dart and to the API, the problems in the form's order, a refusal read onto its
// field, the list's head in its Arabic count, and the form drawing, listing and revealing them.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  MAX_REQUEST_PHOTOS,
  REQUEST_PROBLEM,
  cutDetails,
  problemFrame,
  problemRow,
  problemsFromApi,
  problemsHead,
  requestDetailsProblem,
  requestProblemStep,
  requestProblems,
  requestSpecsToSend,
} from "@/lib/models/requestDraftRules";
import { PROJECT_TYPES, sectionsFor } from "@/lib/generated/projectSchema";

const REPO = join(__dirname, "..", "..", "..", "..");
const DART = readFileSync(join(REPO, "mobile-app/lib/data/projects/request_draft_rules.dart"), "utf8");
const ROUTES = readFileSync(join(REPO, "backend/api/src/request-routes.ts"), "utf8");
const FORM = readFileSync(join(__dirname, "..", "..", "components/me/RequestForm.tsx"), "utf8");

const spec = Object.values(PROJECT_TYPES).find((t) => t.scopes.length > 0)!;
const scope = spec.scopes[0];
type Draft = Parameters<typeof requestProblems>[0];
const fine: Draft = {
  spec, scope, specs: {}, cityChosen: true, lat: null, lng: null, budgetMin: "", budgetMax: "",
  trades: ["سباك"], details: "ترميم حمامين في شقة مسكونة بالكامل", sitePhotos: [], inspiration: [], creating: true,
  rejects: () => null,
};
/** The answers every required question of this type and scope asks, filled from its own options. */
function answered(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of sectionsFor(spec, scope).flatMap((s) => s.fields)) {
    if (!f.required) continue;
    out[f.key] = f.kind === "choice" ? f.options![0] : f.kind === "multiChoice" ? [f.options![0]] : f.kind === "boolean"
      ? true : f.kind === "text" ? "نص" : (f.min ?? 1);
  }
  return out;
}

describe("the sentences and the bounds, the app's and the API's", () => {
  it("every sentence is the Dart's, word for word", () => {
    const consts = new Map<string, string>([["kRequestMaxTrades", "5"], ["kRequestDetailsMinChars", "20"],
      ["kRequestDetailsMaxChars", "4000"], ["kMaxRequestPhotos", "6"]]);
    const dart = new Map<string, string>();
    for (const m of DART.matchAll(/const String (kRequest\w+) =\s*'([^']*)';/g)) {
      dart.set(m[1], m[2].replace(/\$(\w+)/g, (_, k: string) => consts.get(k) ?? `$${k}`));
    }
    const name = (k: string) => `kRequest${k[0].toUpperCase()}${k.slice(1)}`;
    for (const [k, v] of Object.entries(REQUEST_PROBLEM)) expect([k, dart.get(name(k))]).toEqual([k, v]);
    expect(dart.size).toBe(Object.keys(REQUEST_PROBLEM).length);
  });

  it("the bounds are the API's DRAFT_BODY: twenty to four thousand, the Kingdom's box, the ceiling, five trades, six photos", () => {
    expect(ROUTES).toContain("details: { type: 'string', minLength: 20, maxLength: 4000 },");
    expect(ROUTES).toContain("lat: { type: ['number', 'null'], minimum: 15, maximum: 33 },");
    expect(ROUTES).toContain("lng: { type: ['number', 'null'], minimum: 34, maximum: 56 },");
    expect(ROUTES).toContain("budgetMin: { type: 'number', minimum: 0, maximum: 100000000 },");
    expect(ROUTES).toMatch(/tradeIds: \{\s+type: 'array', maxItems: 5,/);
    expect(MAX_REQUEST_PHOTOS).toBe(6);
    expect(DART).toContain("const int kRequestDetailsMinChars = 20;");
    expect(DART).toContain("const double kRequestLatMin = 15, kRequestLatMax = 33, kRequestLngMin = 34, kRequestLngMax = 56;");
  });
});

describe("the description, in the API's unit", () => {
  it("empty, under three words, under twenty code points with the count said, over four thousand", () => {
    expect(requestDetailsProblem("  ")).toBe("اكتب تفاصيل المشروع");
    expect(requestDetailsProblem("دهان شقة")).toBe("لا يمكن أن تكون تفاصيل الخدمة أقل من ثلاث كلمات");
    // The owner's case: three words the old form passed and the API refused as «أحد الحقول غير صحيح».
    expect(requestDetailsProblem("دهان شقة كاملة")).toBe("تفاصيل المشروع قصيرة — اكتب 20 حرفًا على الأقل (كتبت 14)");
    expect(requestDetailsProblem("دهان شقة كاملة بالرياض")).toBeNull();
    // The floor itself: nineteen is short, twenty is enough (a mark is a code point of its own).
    expect(requestDetailsProblem("دهان شقة كاملة جيدا")).toBe("تفاصيل المشروع قصيرة — اكتب 20 حرفًا على الأقل (كتبت 19)");
    expect(requestDetailsProblem("دهان شقة كاملة جيداً")).toBeNull();
    // Code points, not UTF-16 units: an emoji is one (21 units, 15 code points).
    expect(requestDetailsProblem("دهان شقة 😀😀😀😀😀😀")).toBe("تفاصيل المشروع قصيرة — اكتب 20 حرفًا على الأقل (كتبت 15)");
    expect(requestDetailsProblem(`أ ب ${"ج".repeat(3997)}`)).toBe("تفاصيل المشروع أطول من المسموح — 4000 حرف كحد أقصى");
    expect(requestDetailsProblem(`أ ب ${"ج".repeat(3996)}`)).toBeNull();
    expect([...cutDetails("😀".repeat(4001))].length).toBe(4000);
  });
});

describe("every problem, on its field, in the form's order", () => {
  it("a type first; then the scope; nothing more is asked of the catalogue until both are chosen", () => {
    expect(requestProblems({ ...fine, spec: undefined, scope: "" }).map((p) => p.field)).toEqual(["type"]);
    expect(requestProblems({ ...fine, scope: "" }).map((p) => p.message)).toEqual(["اختر نطاق التعاقد"]);
  });

  it("each catalogue question on its own key and its own step; the deadline rule on «موعد نهائي»", () => {
    const missing = requestProblems({ ...fine }).filter((p) => p.field === "spec");
    expect(missing.length).toBeGreaterThan(0);
    for (const p of missing) {
      const at = sectionsFor(spec, scope).findIndex((s) => s.fields.some((f) => f.key === p.specKey));
      expect(requestProblemStep(p, spec, scope)).toBe(at + 1);
      expect(problemFrame(p)).toBe(`spec:${p.specKey}`);
    }
    const ok = answered();
    expect(requestProblems({ ...fine, specs: ok })).toEqual([]);
    const late = requestProblems({ ...fine, specs: { ...ok, startWindow: "غير محدد", hardDeadline: "2026-12-01" } });
    expect(late).toEqual([{ field: "spec", specKey: "hardDeadline", message: "حدد موعد البدء قبل تحديد موعد نهائي" }]);
    // A rude answer is said on its question, with the question's name.
    const text = sectionsFor(spec, scope).flatMap((s) => s.fields).find((f) => f.kind === "text");
    if (text) {
      const rude = requestProblems({ ...fine, specs: { ...ok, [text.key]: "x" }, rejects: (t) => (t === "x" ? "لا" : null) });
      expect(rude).toEqual([{ field: "spec", specKey: text.key, message: `${text.label}: لا` }]);
    }
  });

  it("the city, a pin outside the Kingdom or half a pin, the budgets, the trades, the description, the galleries", () => {
    const ok = answered();
    const at = (d: Partial<Draft>) => requestProblems({ ...fine, specs: ok, ...d });
    expect(at({ cityChosen: false })).toEqual([{ field: "city", message: "اختر مدينة المشروع" }]);
    expect(at({ lat: 24.7, lng: 46.6 })).toEqual([]);
    for (const pin of [{ lat: 14.9, lng: 46 }, { lat: 24, lng: 56.1 }, { lat: 24, lng: null }]) {
      expect(at(pin)).toEqual([{ field: "pin", message: REQUEST_PROBLEM.pinRefused }]);
    }
    expect(at({ budgetMin: "500000", budgetMax: "300000" })).toEqual([{ field: "budgetMin", message: REQUEST_PROBLEM.budgetBackwards }]);
    expect(at({ budgetMin: "100000001", budgetMax: "100000002" }).map((p) => p.field)).toEqual(["budgetMin", "budgetMax"]);
    expect(at({ budgetMin: "300000", budgetMax: "500000" })).toEqual([]);
    expect(at({ trades: [] })).toEqual([{ field: "trades", message: REQUEST_PROBLEM.pickTrade }]);
    expect(at({ trades: ["1", "2", "3", "4", "5", "6"] })).toEqual([{ field: "trades", message: "التخصصات أكثر من المسموح — 5 كحد أقصى" }]);
    expect(at({ details: "دهان شقة كاملة بالرياض", rejects: (t) => (t.includes("دهان") ? "مرفوض" : null) }))
      .toEqual([{ field: "details", message: "مرفوض" }]);
    const seven = Array.from({ length: 7 }, (_, i) => ({ url: `u${i}`, uploadId: `i${i}` }));
    expect(at({ sitePhotos: seven })).toEqual([{ field: "sitePhotos", message: "الصور أكثر من المسموح — 6 كحد أقصى" }]);
    // A photo held by its address is a problem only on a create, and only in a gallery whose copy failed.
    const held = [{ url: "a", uploadId: null }];
    expect(at({ sitePhotos: held })).toEqual([]);
    expect(requestProblems({ ...fine, specs: ok, sitePhotos: held, uncopied: new Set(["sitePhotos"]) }))
      .toEqual([{ field: "sitePhotos", message: REQUEST_PROBLEM.sitePhotoNotUploaded }]);
    expect(requestProblems({ ...fine, specs: ok, creating: false, sitePhotos: held, uncopied: new Set(["sitePhotos"]) })).toEqual([]);
  });

  it("only the questions this type and scope ask are sent, and none left empty", () => {
    const ok = answered();
    expect(requestSpecsToSend(spec, scope, { ...ok, notAsked: "x", [Object.keys(ok)[0]]: "  " })).toEqual(
      Object.fromEntries(Object.entries(ok).slice(1)),
    );
  });
});

describe("a refusal, read onto its field", () => {
  it("a 400's issues by their path, in the form's words, once each", () => {
    const issues = ["/details must NOT have fewer than 20 characters", "/details must NOT have fewer than 20 characters",
      "/tradeIds must NOT have more than 5 items", "/budgetMax must be <= 100000000", "/inspirationUploadIds/0 must be string",
      "/cityId must be integer", "/nonsense must be string", "must have required property 'details'"];
    expect(problemsFromApi({ status: 400, error: { code: "validation_failed", issues } })).toEqual([
      { field: "details", message: REQUEST_PROBLEM.detailsShort },
      { field: "trades", message: REQUEST_PROBLEM.tooManyTrades },
      { field: "budgetMax", message: REQUEST_PROBLEM.budgetMaxTooBig },
      { field: "inspiration", message: REQUEST_PROBLEM.inspirationRefused },
      { field: "city", message: REQUEST_PROBLEM.cityRefused },
    ]);
  });

  it("a 409 or 422 by its field, in the message table's words by its reason, else the field's own sentence", () => {
    expect(problemsFromApi({ status: 409, error: { code: "conflict", reason: "unknown_trade", field: "tradeIds" } }))
      .toEqual([{ field: "trades", message: "إحدى الخدمات غير معروفة في القائمة — اخترها من جديد" }]);
    expect(problemsFromApi({ status: 422, error: { code: "budget_backwards", field: "budgetMax" } }))
      .toEqual([{ field: "budgetMax", message: "الحد الأعلى للميزانية أقل من الحد الأدنى" }]);
    expect(problemsFromApi({ status: 409, error: { code: "conflict", reason: "a_reason_nobody_named", field: "cityId" } }))
      .toEqual([{ field: "city", message: REQUEST_PROBLEM.cityRefused }]);
    // No field, another status, or the network: nothing on a field, and the form says its line.
    expect(problemsFromApi({ status: 409, error: { code: "conflict", reason: "unknown_city" } })).toEqual([]);
    expect(problemsFromApi({ status: 500, error: { code: "internal", field: "details" } })).toEqual([]);
    expect(problemsFromApi({ status: 0, error: { code: "network" } })).toEqual([]);
    expect(DART).toContain("if (named is String && (e.status == 409 || e.status == 422)) {");
  });
});

describe("the list above the form, as the app's _summary says it", () => {
  it("its head in the Arabic count, and each row by its step", () => {
    expect([1, 2, 3, 10, 11, 100].map(problemsHead)).toEqual([
      "يوجد خطأ واحد — اضغط عليه للانتقال إليه",
      "يوجد خطآن — اضغط على أي منها للانتقال إليه",
      "يوجد 3 أخطاء — اضغط على أي منها للانتقال إليه",
      "يوجد 10 أخطاء — اضغط على أي منها للانتقال إليه",
      "يوجد 11 خطأً — اضغط على أي منها للانتقال إليه",
      "يوجد 100 خطأ — اضغط على أي منها للانتقال إليه",
    ]);
    expect(problemRow(4, "اختر تخصصاً")).toBe("الخطوة 5 · اختر تخصصاً");
    const page = readFileSync(join(REPO, "mobile-app/lib/ui/pages/request_form_page.dart"), "utf8");
    expect(page).toContain("? 'يوجد خطأ واحد — اضغط عليه للانتقال إليه'");
    expect(page).toContain(": 'يوجد ${arabicCounted(n, const <String>['خطأ', 'خطآن', 'أخطاء', 'خطأً'])} — اضغط على أي منها للانتقال إليه';");
    expect(page).toContain("'الخطوة ${_stepOf(shown[i]) + 1} · ${shown[i].message}',");
  });
});

describe("the form draws, lists and reveals them", () => {
  it("every field the rules name has its frame, and a step with a problem drawn turns its number red", () => {
    for (const frame of ["type", "scope", "city", "pin", "budget", "trades", "details", "sitePhotos"]) {
      expect(FORM).toContain(`<Framed said={said("${frame}")} frameRef={frameRef("${frame}")}>`);
    }
    // Each question keyed on the type, the scope and itself (a new type's question is a new control), its frame inside
    // the follow-up's entrance (572830dd: a follow-up slides in under its «نعم»).
    expect(FORM).toContain("<FollowUp key={`${typeKey}|${scope}|${f.key}`} on={!!f.whenTrue}>\n      <Framed said={said(`spec:${f.key}`)} frameRef={frameRef(`spec:${f.key}`)}>");
    for (let k = 0; k < 6; k++) expect(FORM).toContain(`red={redSteps.has(${k})}`);
  });

  it("drawn once «أنشر طلبك» was pressed, live from then, the server's until their field changes", () => {
    expect(FORM).toContain("const drawn = tried ? [...problems] : [];");
    expect(FORM).toContain("if (snapshotOf(s.problem) === s.snapshot && !drawn.some((p) => sameProblem(p, s.problem))) drawn.push(s.problem);");
    expect(FORM).toMatch(/setTried\(true\);\s+setServerProblems\(\[\]\);\s+setError\(""\);\s+\/\/[^\n]*\n\s+setUncopied\(new Set\(\)\);\s+const now = inOrder\(problemsWith\(\{ sitePhotos: images\.map\(held\), inspiration: inspiration\.map\(held\), uncopied: new Set\(\) \}\)\);\s+if \(now\.length > 0\) \{\s+reveal\(now\[0\]\);\s+return;\s+\}/);
    // The engine is asked nothing while a problem stands.
    expect(FORM.indexOf("reveal(now[0]);")).toBeLessThan(FORM.indexOf("await loadRequestEngine();\n      // A warning"));
    expect(FORM).toContain("const sent = requestSpecsToSend(spec, scope, specs);");
  });

  it("a tap scrolls the field into view, shakes it once by transform only, and puts the cursor in it; reduced motion, no shake", () => {
    const reveal = FORM.slice(FORM.indexOf("function reveal(p: RequestProblem) {"), FORM.indexOf("/** Section numbers shift"));
    expect(reveal).toContain('el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });');
    expect(reveal).toContain("input?.focus({ preventScroll: true });");
    expect(reveal).toMatch(/if \(reduced\) return;[\s\S]*animate\(el, \{ x: \[/);
    expect(reveal).not.toMatch(/width|height|top:|left:|margin/);
    expect(FORM).toContain("onClick={() => onPick(p)}");
    expect(FORM).toContain("{problemsHead(shown.length)}");
    expect(FORM).toContain("<span className=\"flex-1\">{problemRow(stepOf(p), p.message)}</span>");
    expect(FORM).toContain("onChange={(e) => setDetails(cutDetails(e.target.value))}");
  });
});

