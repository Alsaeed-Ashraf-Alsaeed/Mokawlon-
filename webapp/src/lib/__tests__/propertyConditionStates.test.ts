// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «حالة العقار» OFFERS ONLY THE STATES THAT CAN APPLY (the app's commit that retires «تحت الإنشاء» and «عظم» and its property_condition_states_test.dart; pathwalk
// F26; the owner, 23 Nov 2026: «17-fix it»). On an apartment the form offered «جديد · مستعمل · تحت الإنشاء · عظم» while the
// category row above it already had «قيد الإنشاء» (with «مشروع على الخارطة» and «عظم (هيكل إنشائي)» as types of their own): the
// same question twice, with answers that could disagree. A built thing is new or used; a thing still being built is posted under
// its category. The retired words stay in the field's options (append-only: the server checks an answer against them), so an
// advert that already holds one keeps it, draws it, and saves.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PROPERTY_TYPES, type PropertyTypeSpec, type SpecField } from "@/lib/generated/propertySchema";
import { askedRule } from "@/lib/models/propertyAsked";
import { validateSpecField } from "@/lib/models/projectBrief";
import { typeFilterOf } from "@/lib/models/typeFilters";
import { choiceView } from "@/components/catalogue/SpecInput";

const APPLICABLE = ["جديد", "مستعمل"];
const OVERLAP = ["تحت الإنشاء", "عظم"];
const SCHEMA = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/data/properties/property_schema.dart"), "utf8");

const conditions = (): { spec: PropertyTypeSpec; field: SpecField }[] =>
  PROPERTY_TYPES.flatMap((spec) => spec.fields.filter((f) => f.key === "condition").map((field) => ({ spec, field })));
const retiredOf = (spec: PropertyTypeSpec) => askedRule(spec.key, "condition").retired ?? [];

describe("the app's rule", () => {
  it("both of the app's «حالة العقار» questions retire the same two words, and keep all four options", () => {
    const retired = SCHEMA.match(/options: <String>\['جديد', 'مستعمل', 'تحت الإنشاء', 'عظم'\], retired: <String>\['تحت الإنشاء', 'عظم'\],/g);
    expect(retired).toHaveLength(2);
    expect(SCHEMA.match(/key: 'condition'/g)).toHaveLength(2);
  });
});

describe("every type that asks it offers «جديد» and «مستعمل» and nothing the category row says", () => {
  it("CONTROL: the catalogue has types that ask «حالة العقار», in every built group but the one under construction", () => {
    const groups = new Set(conditions().map((c) => c.spec.group));
    expect(conditions().length).toBeGreaterThan(20);
    for (const g of ["residential", "commercial", "leisure"]) expect(groups.has(g), g).toBe(true);
    expect(groups.has("underConstruction"), "a project on plan and a shell are never asked it").toBe(false);
  });

  it("the form's chips: «جديد» and «مستعمل», not «تحت الإنشاء» or «عظم»", () => {
    for (const { spec, field } of conditions()) {
      const offered = choiceView(field, [], "", false, retiredOf(spec)).shown;
      expect(offered, `${spec.key} offers ${offered}`).toEqual(APPLICABLE);
    }
  });

  it("the options themselves are untouched, and a stored «عظم» still draws, can be changed, and saves", () => {
    for (const { spec, field } of conditions()) {
      expect(field.options, spec.key).toEqual([...APPLICABLE, ...OVERLAP]);
      expect(retiredOf(spec), spec.key).toEqual(OVERLAP);
      // An advert that already holds one: the answer stays on screen, so it can be seen and changed.
      expect(choiceView(field, ["عظم"], "", false, retiredOf(spec)).shown, spec.key).toEqual([...APPLICABLE, "عظم"]);
      // An advert that holds it must still save: it validates as it did.
      expect(validateSpecField(field, "عظم", { allowOther: true }), `${spec.key}: «عظم» must still validate`).toBeNull();
      expect(validateSpecField(field, "تحت الإنشاء", { allowOther: true }), `${spec.key}: «تحت الإنشاء» must still validate`).toBeNull();
    }
  });

  it("the types under construction ask no condition at all, as before", () => {
    for (const spec of PROPERTY_TYPES.filter((t) => t.group === "underConstruction")) {
      expect(spec.fields.filter((f) => f.key === "condition"), spec.key).toEqual([]);
    }
  });

  it("the board's filter offers only the states that can apply too", () => {
    let offered = 0;
    for (const { spec } of conditions()) {
      for (const group of ["sale", "rent"]) {
        const filter = typeFilterOf(spec.key, group, "condition");
        if (filter === null) continue;
        offered++;
        expect([...filter.options], `${spec.key} under ${group}`).toEqual(APPLICABLE);
      }
    }
    expect(offered, "CONTROL: some types do filter by it").toBeGreaterThan(5);
  });
});
