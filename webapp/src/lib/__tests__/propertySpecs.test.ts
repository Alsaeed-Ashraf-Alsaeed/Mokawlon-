// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MAX_SPEC_ENTRIES, typeSpec, type SpecField } from "@/lib/generated/propertySchema";
import { askedFields } from "@/lib/models/propertyAsked";
import { validatePropertySpecs } from "@/lib/models/propertySpecs";

// The property form's step 3 is checked as property_form_page.dart's `_validateStep` checks it: `validateSpecs`, the
// ceiling first, then every question the form asks (`askedFields`, the app's 1a511bdf) through `validateSpecField` with
// «أخرى» allowed, as the form offers it; a «مطلوب» ad's unanswered questions are passed over.
const ROOT = join(__dirname, "..", "..", "..", "..");
const SCHEMA = readFileSync(join(ROOT, "mobile-app/lib/data/properties/property_schema.dart"), "utf8");
const FORM = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_form_page.dart"), "utf8");
const SITE = readFileSync(join(__dirname, "..", "..", "components/properties/PropertyForm.tsx"), "utf8");

const villa = typeSpec("villa")!;
// What a villa for sale is asked before anything is answered.
const fields = askedFields(villa, "sale", {});
const field = (pick: (f: SpecField) => boolean) => {
  const f = fields.find(pick);
  if (!f) throw new Error("the villa asks no such question");
  return f;
};
/** Every required question answered well, the way a publisher who filled the step leaves it. */
function whole(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (!f.required) continue;
    if (f.kind === "integer" || f.kind === "decimal") out[f.key] = f.min ?? 0;
    else if (f.kind === "choice") out[f.key] = f.options![0];
    else if (f.kind === "multiChoice") out[f.key] = [f.options![0]];
    else if (f.kind === "boolean") out[f.key] = true;
    else out[f.key] = "نص";
  }
  return out;
}

describe("the app's validateSpecs, on the site's form", () => {
  it("the Dart: the ceiling before the questions, every question with «أخرى» allowed, and the form offers it", () => {
    const body = SCHEMA.slice(SCHEMA.indexOf("String? validateSpecs("), SCHEMA.indexOf("const List<String> kPropertyRejectReasons"));
    expect(body.indexOf("specs.length > kMaxSpecEntries")).toBeGreaterThan(-1);
    expect(body.indexOf("specs.length > kMaxSpecEntries")).toBeLessThan(body.indexOf("for (final SpecField field in askedFields(spec, offer, specs))"));
    expect(body).toContain("if (wanted && specAnswerMissing(specs[field.key])) continue;");
    expect(body).toContain("validateSpecField(field, specs[field.key], allowOther: true)");
    expect(body).toContain("'عدد المواصفات أكبر من المسموح'");
    // In the order the step draws them: the area first, then only the answers the form asked.
    expect(FORM).toContain("return _areaProblem() ?? validateSpecs(spec, _offer!, _askedSpecs);");
    const input = FORM.slice(FORM.indexOf("SpecFieldInput("), FORM.indexOf("onChanged:", FORM.indexOf("SpecFieldInput(")));
    expect(input).toContain("allowOther: true,");
    // The site's step 3 is this function, and nothing of its own.
    expect(SITE).toContain("return areaProblem(areaQ, area) ?? validatePropertySpecs(spec, offer, askedSpecs);");
    // It draws, checks and sends only what it asked, a «مطلوب» ad's questions optional, as the Dart's form does.
    expect(FORM).toContain("final List<SpecField> fields = askedFields(spec, _offer!, _specs);");
    expect(SITE).toContain("askedFields(spec, offer, specs)");
    expect(FORM).toContain("specs: _askedSpecs,");
    expect(SITE).toContain("specs: askedSpecs,");
    expect(FORM).toContain("optional: _isWanted,");
    expect(SITE).toContain("optional={isWanted}");
  });

  it("a whole step passes; a required question left empty is asked for by its name", () => {
    expect(validatePropertySpecs(villa, "sale", whole())).toBeNull();
    const first = fields.find((f) => f.required)!;
    const answers = whole();
    delete answers[first.key];
    expect(validatePropertySpecs(villa, "sale", answers)).toBe(`أدخل ${first.label}`);
  });

  it("«أخرى» is an answer once something is written in it; bare, or twice in a multi-choice, it is refused on its question", () => {
    const choice = field((f) => f.kind === "choice" && !f.options!.includes("أخرى"));
    const multi = field((f) => f.kind === "multiChoice" && !f.options!.includes("أخرى"));
    expect(validatePropertySpecs(villa, "sale", { ...whole(), [choice.key]: "أخرى: بلاط بورسلان" })).toBeNull();
    expect(validatePropertySpecs(villa, "sale", { ...whole(), [choice.key]: "أخرى" })).toBe(`${choice.label}: اكتب ما تقصده في «أخرى»`);
    expect(validatePropertySpecs(villa, "sale", { ...whole(), [multi.key]: [multi.options![0], "أخرى: طاقة شمسية"] })).toBeNull();
    expect(validatePropertySpecs(villa, "sale", { ...whole(), [multi.key]: ["أخرى: أ", "أخرى: ب"] })).toBe(`${multi.label}: «أخرى» مرة واحدة فقط`);
    // What is neither an option nor «أخرى» is still refused, as the old check never did.
    expect(validatePropertySpecs(villa, "sale", { ...whole(), [choice.key]: "شيء آخر" })).toBe(`${choice.label}: اختر من القائمة`);
  });

  it("the ceiling is said before any question's own problem, as the Dart orders them", () => {
    const answers: Record<string, unknown> = {};
    for (let i = 0; i <= MAX_SPEC_ENTRIES; i++) answers[`extra${i}`] = 1;
    expect(Object.keys(answers).length).toBe(MAX_SPEC_ENTRIES + 1);
    // Every required question is still empty here: the ceiling speaks first all the same.
    expect(validatePropertySpecs(villa, "sale", answers)).toBe("عدد المواصفات أكبر من المسموح");
    delete answers.extra0;
    expect(validatePropertySpecs(villa, "sale", answers)).toBe(`أدخل ${fields.find((f) => f.required)!.label}`);
  });

  it("a number out of its range says the range, in the Dart's words", () => {
    const n = field((f) => f.kind === "integer" && f.max !== undefined);
    expect(validatePropertySpecs(villa, "sale", { ...whole(), [n.key]: n.max! + 1 })).toBe(`${n.label}: أعلى قيمة ${n.max}`);
  });
});
