// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PROJECT_TYPES,
  SCOPES_NAMING_THE_SUPPLIER,
  fieldsFor,
  sectionsFor,
  type ProjectScope,
  type ProjectTypeSpec,
} from "@/lib/generated/projectSchema";
import { askedServiceFromJson } from "@/lib/models/askedService";
import { validateProjectSpecsSection } from "@/lib/models/projectBrief";
import { requestSpecsToSend } from "@/lib/models/requestDraftRules";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

/**
 * The project form asks each fact once, and nothing that cannot apply — the app's
 * test/project_form_one_question_each_test.dart (pathwalk F05, 22 Nov 2026; the owner: «fix it»), question for question.
 * The pairs, the types and the scopes are NAMED here, not read from the catalogue's own lists, so a list that drifts
 * fails; the mirror itself is held to the Dart by project.test.ts's generator check.
 */
const DART = readFileSync(join(__dirname, "../../../../mobile-app/lib/data/projects/project_schema.dart"), "utf8");

/** The two contracts whose names say who supplies the materials: «توريد وتنفيذ» and «مصنعية فقط». */
const SCOPES_THAT_SAY_SUPPLIER: ProjectScope[] = ["supplyAndInstall", "labourOnly"];

/** One fact, two questions: a type's own question (left) and the shared one it makes a repeat (right). */
const SAME_FACT: Array<[string, string]> = [
  ["buildingSubType", "propertyKind"], // «نوع المبنى» / «نوع العقار»
  ["slabsCount", "floors"], // «عدد الأسقف» / «عدد الأدوار المشمولة»
  ["finishLevel", "materialGrade"], // «مستوى التشطيب» / «مستوى المواد المطلوب»
  ["facadeAreaM2", "builtArea"], // «مساحة الواجهة» / «المساحة المشمولة بالعمل»
  ["gardenAreaM2", "builtArea"], // «مساحة الحديقة»
  ["poolAreaM2", "builtArea"], // «مساحة المسبح»
];

const ALL = Object.values(PROJECT_TYPES);
const forms = (): Array<[ProjectTypeSpec, ProjectScope]> => ALL.flatMap((t) => t.scopes.map((s) => [t, s] as [ProjectTypeSpec, ProjectScope]));
const asked = (key: string, scope: ProjectScope): string[] => fieldsFor(PROJECT_TYPES[key], scope).map((f) => f.key);

describe("ONE FACT, ONE QUESTION, in every form", () => {
  it("no form asks one fact twice, and no two of its questions share a label", () => {
    let count = 0;
    for (const [t, s] of forms()) {
      count++;
      const fields = fieldsFor(t, s);
      const keys = fields.map((f) => f.key);
      for (const [own, shared] of SAME_FACT) {
        expect(keys.includes(own) && keys.includes(shared), `${t.key}/${s} asks ${own} and ${shared}, one fact twice`).toBe(false);
      }
      const labels = fields.map((f) => f.label.trim());
      expect(new Set(labels).size, `${t.key}/${s}: two questions read the same: ${labels}`).toBe(labels.length);
    }
    expect(count, "the walk over the catalogue read almost nothing").toBeGreaterThan(150);
  });

  it("«توريد المواد» is never asked under a contract whose name already says it; a maintenance contract still asks it", () => {
    // The app's list, read from its Dart as well as named here.
    expect(DART).toMatch(/const List<ProjectScope> kScopesNamingTheSupplier = <ProjectScope>\[\s*ProjectScope\.supplyAndInstall,\s*ProjectScope\.labourOnly,\s*\];/);
    expect(SCOPES_NAMING_THE_SUPPLIER).toEqual(SCOPES_THAT_SAY_SUPPLIER);
    let stillAsked = 0;
    for (const [t, s] of forms()) {
      if (SCOPES_THAT_SAY_SUPPLIER.includes(s)) {
        expect(asked(t.key, s), `${t.key}/${s}`).not.toContain("materialsBy");
        // An answer left in the form from another scope is still not sent.
        expect(requestSpecsToSend(t, s, { materialsBy: "على المالك بالكامل" }), `${t.key}/${s}: an answer from another scope still goes`).toEqual({});
      } else if (s === "maintenanceContract" && asked(t.key, s).includes("materialsBy")) {
        stillAsked++;
      }
    }
    // A maintenance contract names no supplier of its parts: the types whose list asks it still do (the systems).
    expect(asked("cctv", "maintenanceContract")).toContain("materialsBy");
    expect(asked("cctv", "supplyAndInstall")).not.toContain("materialsBy");
    expect(stillAsked).toBeGreaterThan(0);
    // The scope question itself is the one kept: every type still offers at least one scope.
    for (const t of ALL) expect(t.scopes.length, t.key).toBeGreaterThan(0);
    // The answer still goes where the scope does not say it: an old project's «توريد المواد» is kept on a maintenance one.
    expect(requestSpecsToSend(PROJECT_TYPES.cctv, "maintenanceContract", { materialsBy: "على المالك بالكامل" })).toEqual({ materialsBy: "على المالك بالكامل" });
  });

  it("a building not yet built is never asked whether anyone lives in it", () => {
    // «حالة العقار»: تحت الإنشاء، جديد غير مسكون، مسكون حالياً، مغلق، قديم يحتاج ترميم. None of it is true of a plot with
    // no building on it, or of a building the project itself puts up.
    for (const key of ["structure", "turnkey", "sitework"]) {
      for (const s of PROJECT_TYPES[key].scopes) expect(asked(key, s), `${key}/${s}`).not.toContain("propertyStatus");
    }
    // A standing building still says it (an extension on a lived-in house, a façade, a finishing job).
    for (const key of ["extension", "facade", "finishing", "renovation"]) {
      expect(asked(key, "supplyAndInstall"), key).toContain("propertyStatus");
    }
  });

  it("a lift is not asked whether there is a lift, nor which one floor the work is on", () => {
    for (const s of PROJECT_TYPES.elevators.scopes) {
      expect(asked("elevators", s), s).not.toContain("hasElevator");
      expect(asked("elevators", s), s).not.toContain("floorLevel");
      expect(asked("elevators", s), `${s}: how many floors the lift serves`).toContain("floors");
    }
  });

  it("every type that asks «نوع المبنى» asks it instead of «نوع العقار», and requires it as that one was", () => {
    const building = ["structure", "turnkey", "designSupervision", "siteSupervision", "soilTesting"];
    expect(ALL.filter((t) => t.fields.some((f) => f.key === "buildingSubType")).map((t) => t.key).sort()).toEqual([...building].sort());
    for (const key of building) {
      const t = PROJECT_TYPES[key];
      const ask = t.fields.find((f) => f.key === "buildingSubType")!;
      expect(ask.required, key).toBe(true);
      for (const s of t.scopes) {
        expect(asked(key, s), `${key}/${s}`).not.toContain("propertyKind");
        const sections = sectionsFor(t, s);
        // Everything else on the first step answered: the building is what it still asks.
        const rest: Record<string, unknown> = Object.fromEntries(
          sections[0].fields.filter((f) => f.key !== "buildingSubType" && f.required).map((f) => [f.key, (f.options ?? []).length === 0 ? "نص" : f.options![0]]),
        );
        expect(validateProjectSpecsSection(t, s, rest, 0, sections), `${key}/${s}`).toBe("أدخل نوع المبنى");
        expect(validateProjectSpecsSection(t, s, { ...rest, buildingSubType: ask.options![0] }, 0, sections), `${key}/${s}`).toBeNull();
      }
    }
  });

  it("two questions that shared a label say apart what they ask, and a design is asked no free-text building", () => {
    const label = (type: string, key: string) => PROJECT_TYPES[type].fields.find((f) => f.key === key)!.label;
    // «نوع الحمام» was `bathroomSubType`'s label and `showerType`'s; «الحالة الحالية» read as «حالة العقار» again. Keys and
    // options are stored and stay.
    expect(label("bathroom", "showerType")).toBe("طريقة الاستحمام");
    expect(label("bathroom", "bathroomSubType")).toBe("نوع الحمام");
    expect(label("finishing", "currentState")).toBe("وضع التشطيب الحالي");
    expect(DART).toContain("key: 'showerType', label: 'طريقة الاستحمام'");
    expect(DART).toContain("key: 'currentState', label: 'وضع التشطيب الحالي'");
    // «نوع المبنى المطلوب تصميمه» is asked no more, and its key is not given to another question.
    expect(PROJECT_TYPES.designSupervision.fields.map((f) => f.key)).toEqual(["buildingSubType", "landArea", "designStage"]);
    for (const t of ALL) expect(t.fields.map((f) => f.key), t.key).not.toContain("buildingType");
  });
});

/** The form on an edit of [type] under [scope], every question drawn without a click. */
async function drawn(type: string, scope: ProjectScope, specs: Record<string, unknown>): Promise<string> {
  const { RequestForm } = await import("@/components/me/RequestForm");
  const spec = PROJECT_TYPES[type];
  const existing = askedServiceFromJson(
    { projectType: type, contractScope: scope, specs, location: "الرياض", serviceDetails: "تفاصيل", services: spec.trades },
    { id: "2026-11-23 10:00:00", customerPhone: "+9665XXXXXXXX" },
  );
  return renderToStaticMarkup(createElement(RequestForm, { phone: "+9665XXXXXXXX", owner: null, existing }));
}

/** Whether the form draws a question by its words: its label over a number, a text or a pick, or its group's name. */
const draws = (html: string, label: string): boolean => html.includes(`>${label}<`) || html.includes(`aria-label="${label}"`);

describe("«بناء عظم» as the walk saw it, in the real form", () => {
  for (const scope of SCOPES_THAT_SAY_SUPPLIER) {
    it(`${scope}: «نوع المبنى» and «عدد الأسقف» asked; «نوع العقار», «حالة العقار», «عدد الأدوار المشمولة» and «توريد المواد» not`, async () => {
      const html = await drawn("structure", scope, { buildingSubType: "فيلا أو قصر مستقل", accessRoad: "شارع فرعي", startWindow: "خلال شهر" });
      // The words are the questions' own, so the names below cannot drift from the keys they stand for.
      const labelOf = (key: string) => forms().flatMap(([t, s]) => fieldsFor(t, s)).find((f) => f.key === key)?.label;
      const named: Record<string, string> = {
        buildingSubType: "نوع المبنى", slabsCount: "عدد الأسقف", builtArea: "المساحة المشمولة بالعمل", decisionMaker: "صاحب القرار",
        propertyKind: "نوع العقار", propertyStatus: "حالة العقار", floors: "عدد الأدوار المشمولة", materialsBy: "توريد المواد",
        materialGrade: "مستوى المواد المطلوب", paymentPreference: "طريقة الدفع المفضلة",
      };
      for (const [key, label] of Object.entries(named)) expect(labelOf(key), key).toBe(label);
      // The contract is still asked, on the first step.
      expect(html).toContain("نطاق التعاقد");
      for (const label of ["نوع المبنى", "عدد الأسقف", "المساحة المشمولة بالعمل", "صاحب القرار"]) expect(draws(html, label), label).toBe(true);
      for (const label of ["نوع العقار", "حالة العقار", "عدد الأدوار المشمولة", "توريد المواد"]) expect(draws(html, label), label).toBe(false);
      // The contract step is drawn, with the rest of its block.
      for (const label of ["مستوى المواد المطلوب", "طريقة الدفع المفضلة"]) expect(draws(html, label), label).toBe(true);
    });
  }
});
