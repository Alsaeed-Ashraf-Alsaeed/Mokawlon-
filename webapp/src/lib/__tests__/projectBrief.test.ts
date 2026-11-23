// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  MAX_PROJECT_SPEC_ENTRIES,
  PROJECT_TYPES,
  sectionsFor,
} from "@/lib/generated/projectSchema";
import {
  answerMissing,
  validateProjectSpecs,
  validateProjectSpecsSection,
  validateSpecField,
} from "@/lib/models/projectBrief";

/**
 * The site's copy of the catalogue's validation, pinned against the Dart's.
 *
 * These cases are deliberately the same ones
 * `mobile-app/test/project_schema_test.dart` asserts, with the same expected
 * Arabic — because the two forms write the same document and a customer who
 * fills the phone's form and then the browser's must be told the same thing
 * about the same answer. The strings are the settled dialect
 * `validateSpecField` has always produced; they are what people have learned to
 * read, and a second dialect is a second product.
 */
const bathroom = PROJECT_TYPES.bathroom;
const scope = "supplyAndInstall" as const;

const answered = (): Record<string, unknown> => ({
  bathroomCount: 2,
  propertyKind: "شقة",
  propertyStatus: "مسكون حالياً",
  accessRoad: "شارع فرعي",
  startWindow: "خلال أسبوع",
  materialsBy: "على المقاول بالكامل",
});

describe("answerMissing", () => {
  it("treats a blank string and an empty list as no answer", () => {
    // Treating either as an answer is how a required question passes with
    // nothing in it.
    expect(answerMissing(undefined)).toBe(true);
    expect(answerMissing(null)).toBe(true);
    expect(answerMissing("")).toBe(true);
    expect(answerMissing("   ")).toBe(true);
    expect(answerMissing([])).toBe(true);
    expect(answerMissing(0)).toBe(false);
    expect(answerMissing(false)).toBe(false);
    expect(answerMissing("شقة")).toBe(false);
    expect(answerMissing(["كهرباء"])).toBe(false);
  });
});

describe("validateSpecField", () => {
  const field = (over: Record<string, unknown>) =>
    ({ key: "k", label: "الحقل", kind: "text", options: [], ...over }) as never;

  it("an optional blank is fine; a required blank is not", () => {
    expect(validateSpecField(field({}), "")).toBeNull();
    expect(validateSpecField(field({ required: true }), "")).toBe("أدخل الحقل");
  });

  it("numbers are bounded, and the message names the bound", () => {
    const n = field({ kind: "integer", min: 1, max: 10 });
    expect(validateSpecField(n, 5)).toBeNull();
    expect(validateSpecField(n, "5")).toBeNull();
    expect(validateSpecField(n, 0)).toBe("الحقل: أقل قيمة 1");
    expect(validateSpecField(n, 11)).toBe("الحقل: أعلى قيمة 10");
    expect(validateSpecField(n, "كثير")).toBe("الحقل: أدخل رقمًا صحيحًا");
  });

  it("a choice must come from the list, and a multiChoice from it entirely", () => {
    const c = field({ kind: "choice", options: ["أ", "ب"] });
    expect(validateSpecField(c, "أ")).toBeNull();
    expect(validateSpecField(c, "ج")).toBe("الحقل: اختر من القائمة");

    const m = field({ kind: "multiChoice", options: ["أ", "ب"] });
    expect(validateSpecField(m, ["أ", "ب"])).toBeNull();
    expect(validateSpecField(m, ["أ", "ج"])).toBe("الحقل: اختر من القائمة");
    expect(validateSpecField(m, "أ")).toBe("الحقل: اختر من القائمة");
  });

  it("a boolean is a boolean and text is bounded", () => {
    expect(validateSpecField(field({ kind: "boolean" }), true)).toBeNull();
    expect(validateSpecField(field({ kind: "boolean" }), "نعم")).toBe(
      "الحقل: قيمة غير صالحة",
    );
    expect(validateSpecField(field({ kind: "text" }), "x".repeat(501))).toBe(
      "الحقل: نص أطول من المسموح",
    );
  });
});

describe("validateProjectSpecs", () => {
  it("a fully answered form passes", () => {
    expect(validateProjectSpecs(bathroom, scope, answered())).toBeNull();
  });

  it("a missing required answer is reported in the settled dialect", () => {
    const specs = answered();
    delete specs.accessRoad;
    expect(validateProjectSpecs(bathroom, scope, specs)).toBe(
      "أدخل الوصول للموقع",
    );
  });

  it("an off-list choice is refused", () => {
    expect(
      validateProjectSpecs(bathroom, scope, {
        ...answered(),
        propertyKind: "قصر فضائي",
      }),
    ).toBe("نوع العقار: اختر من القائمة");
  });

  it("a number outside its bounds is refused", () => {
    expect(
      validateProjectSpecs(bathroom, scope, { ...answered(), bathroomCount: 0 }),
    ).toBe("عدد دورات المياه: أقل قيمة 1");
  });

  it("a map larger than the rules will store is refused first", () => {
    const specs = answered();
    for (let i = 0; i <= MAX_PROJECT_SPEC_ENTRIES; i++) specs[`junk${i}`] = i;
    expect(validateProjectSpecs(bathroom, scope, specs)).toBe(
      "عدد المواصفات أكبر من المسموح",
    );
  });

  it("a binding deadline with no start date is refused, but only after every "
    + "field-level problem", () => {
    const ok: Record<string, unknown> = {
      ...answered(),
      startWindow: "غير محدد",
      hardDeadline: "قبل رمضان",
    };
    expect(validateProjectSpecs(bathroom, scope, ok)).toBe(
      "حدد موعد البدء قبل تحديد موعد نهائي",
    );

    // A field-level problem still wins: it is the one the customer is looking at.
    const both = { ...ok };
    delete both.propertyKind;
    expect(validateProjectSpecs(bathroom, scope, both)).toBe("أدخل نوع العقار");

    // An empty deadline is not a deadline.
    expect(
      validateProjectSpecs(bathroom, scope, {
        ...answered(),
        startWindow: "غير محدد",
        hardDeadline: "   ",
      }),
    ).toBeNull();
  });
});

describe("validateProjectSpecsSection", () => {
  it("a step reports only its own problems", () => {
    const sections = sectionsFor(bathroom, scope);
    const empty = {};
    expect(validateProjectSpecsSection(bathroom, scope, empty, 0, sections)).toBe(
      "أدخل عدد دورات المياه",
    );
    expect(validateProjectSpecsSection(bathroom, scope, empty, 1, sections)).toBe(
      "أدخل الوصول للموقع",
    );
    expect(validateProjectSpecsSection(bathroom, scope, empty, 2, sections)).toBe(
      "أدخل موعد البدء",
    );
    // The contract step's one required question, «توريد المواد», is the scope's own answer under «توريد وتنفيذ»
    // (kScopesNamingTheSupplier), so it asks nothing that blocks; a maintenance contract, which names no supplier, still
    // does (a technical system's).
    expect(validateProjectSpecsSection(bathroom, scope, empty, 3, sections)).toBeNull();
    const cctv = PROJECT_TYPES.cctv;
    expect(
      validateProjectSpecsSection(cctv, "maintenanceContract", empty, 3, sectionsFor(cctv, "maintenanceContract")),
    ).toBe("أدخل توريد المواد");
    expect(validateProjectSpecsSection(cctv, "labourOnly", empty, 3, sectionsFor(cctv, "labourOnly"))).toBeNull();
    expect(validateProjectSpecsSection(bathroom, scope, empty, 9, sections)).toBeNull();
  });
});

describe("drift against the Dart's messages", () => {
  // The strings, not just the logic. A reworded message on one side and not the
  // other is two products telling a customer different things about the same
  // blank field.
  const dart = readFileSync(
    join(process.cwd(), "../mobile-app/lib/data/catalogue/spec_field.dart"),
    "utf8",
  );
  const schema = readFileSync(
    join(process.cwd(), "../mobile-app/lib/data/projects/project_schema.dart"),
    "utf8",
  );

  it("every message this file produces exists verbatim in the Dart", () => {
    expect(dart).toContain("'أدخل ${field.label}'");
    expect(dart).toContain("'${field.label}: أدخل رقمًا صحيحًا'");
    expect(dart).toContain("'${field.label}: أقل قيمة ${field.min}'");
    expect(dart).toContain("'${field.label}: أعلى قيمة ${field.max}'");
    expect(dart).toContain("'${field.label}: اختر من القائمة'");
    expect(dart).toContain("'${field.label}: قيمة غير صالحة'");
    expect(dart).toContain("'${field.label}: نص أطول من المسموح'");
    expect(schema).toContain("'عدد المواصفات أكبر من المسموح'");
    expect(schema).toContain("'حدد موعد البدء قبل تحديد موعد نهائي'");
  });

  it("the text ceiling matches", () => {
    expect(dart).toContain("value.length > 500");
  });
});
