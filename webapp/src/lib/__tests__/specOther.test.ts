// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PROJECT_TYPES, fieldsFor } from "@/lib/generated/projectSchema";
import type { SpecField } from "@/lib/generated/propertySchema";
import { validateProjectSpecs, validateSpecField } from "@/lib/models/projectBrief";
import { requestProblems } from "@/lib/models/requestDraftRules";
import {
  OTHER_OPTION,
  OTHER_PREFIX,
  OTHER_TEXT_MAX,
  isOtherAnswer,
  otherAnswer,
  otherText,
} from "@/lib/models/specOther";
import {
  SEARCHABLE_CHOICES,
  SPEC_CHOICE_COPY,
  SpecInput,
  choiceMatches,
  choiceTapped,
  choiceView,
  otherBoxTyped,
  otherTapped,
  searchFold,
  storedOtherText,
  type SpecValue,
} from "@/components/catalogue/SpecInput";

/**
 * «أخرى» on every choice of the project form (the app's ccf2819b; the owner, 10 Nov 2026: "add other with every
 * select"), and the search over a long one (f3fb2314): the cases of mobile-app/test/spec_other_answer_test.dart, with
 * the Dart's own words pinned beside them.
 */
const APP = (p: string) => readFileSync(join(process.cwd(), "..", "mobile-app", p), "utf8");
const SITE = (p: string) => readFileSync(join(process.cwd(), "src", p), "utf8");

const field = (over: Partial<SpecField>): SpecField =>
  ({ key: "k", label: "الحقل", kind: "choice", options: [], required: false, ...over }) as SpecField;
const one = field({ kind: "choice", label: "التشطيب", options: ["عادي", "لوكس"] });
const many = field({ kind: "multiChoice", label: "المرافق", options: ["مصعد", "مسبح"] });
const hasOther = field({ kind: "choice", label: "نوع العطل", options: ["تسريب", OTHER_OPTION] });

describe("the «أخرى» answer (spec_field.dart)", () => {
  it("«أخرى: » and what was written; bare «أخرى» while nothing is written", () => {
    expect(otherAnswer("عزل مائي")).toBe("أخرى: عزل مائي");
    expect(otherAnswer("  عزل  ")).toBe("أخرى: عزل");
    expect(otherAnswer("   ")).toBe(OTHER_OPTION);
    expect(otherText("أخرى: عزل مائي")).toBe("عزل مائي");
    expect(otherText(OTHER_OPTION)).toBe("");
    expect(otherText("لوكس")).toBe("");
    expect(isOtherAnswer("أخرى: x")).toBe(true);
    expect(isOtherAnswer(OTHER_OPTION)).toBe(true);
    expect(isOtherAnswer("لوكس")).toBe(false);
    expect(isOtherAnswer("منشأة أخرى")).toBe(false);
    expect(isOtherAnswer(null)).toBe(false);
  });

  it("a choice: «أخرى: …» passes only where it is allowed, and the options still pass", () => {
    expect(validateSpecField(one, "لوكس", { allowOther: true })).toBeNull();
    expect(validateSpecField(one, "أخرى: رخام", { allowOther: true })).toBeNull();
    expect(validateSpecField(one, "أخرى: رخام")).toBe("التشطيب: اختر من القائمة");
    expect(validateSpecField(one, "غير موجود", { allowOther: true })).toBe("التشطيب: اختر من القائمة");
  });

  it("a bare «أخرى» (chosen, nothing written) is refused and says what to do; the text has a ceiling", () => {
    expect(validateSpecField(one, OTHER_OPTION, { allowOther: true })).toBe("التشطيب: اكتب ما تقصده في «أخرى»");
    expect(validateSpecField(one, "أخرى:    ", { allowOther: true })).toBe("التشطيب: اكتب ما تقصده في «أخرى»");
    expect(validateSpecField(one, otherAnswer("ا".repeat(OTHER_TEXT_MAX)), { allowOther: true })).toBeNull();
    expect(validateSpecField(one, otherAnswer("ا".repeat(OTHER_TEXT_MAX + 1)), { allowOther: true })).toBe(
      "التشطيب: نص «أخرى» أطول من المسموح",
    );
  });

  it("a multi-choice holds one «أخرى» among its options, never two", () => {
    expect(validateSpecField(many, ["مصعد", "أخرى: ساونا"], { allowOther: true })).toBeNull();
    expect(validateSpecField(many, ["أخرى: ساونا", "أخرى: جيم"], { allowOther: true })).toBe("المرافق: «أخرى» مرة واحدة فقط");
    expect(validateSpecField(many, ["مصعد", OTHER_OPTION], { allowOther: true })).toBe("المرافق: اكتب ما تقصده في «أخرى»");
    expect(validateSpecField(many, ["مصعد", "أخرى: ساونا"])).toBe("المرافق: اختر من القائمة");
    expect(validateSpecField(many, ["مصعد", "سونا"], { allowOther: true })).toBe("المرافق: اختر من القائمة");
  });

  it("a question that already lists a plain «أخرى» keeps it as a good answer; a required one is answered by a written «أخرى»", () => {
    expect(validateSpecField(hasOther, OTHER_OPTION, { allowOther: true })).toBeNull();
    expect(validateSpecField(hasOther, OTHER_OPTION)).toBeNull();
    expect(validateSpecField(hasOther, "أخرى: رخام", { allowOther: true })).toBeNull();
    const req = field({ kind: "choice", label: "س", options: ["أ"], required: true });
    expect(validateSpecField(req, null, { allowOther: true })).toBe("أدخل س");
    expect(validateSpecField(req, "أخرى: ب", { allowOther: true })).toBeNull();
  });

  it("the project form: every choice question of every type takes a written «أخرى» and refuses it bare", () => {
    let seen = 0;
    for (const spec of Object.values(PROJECT_TYPES)) {
      for (const scope of spec.scopes) {
        for (const f of fieldsFor(spec, scope)) {
          if (f.kind !== "choice" && f.kind !== "multiChoice") continue;
          seen++;
          const written = f.kind === "choice" ? "أخرى: شيء" : ["أخرى: شيء"];
          expect(validateProjectSpecs(spec, scope, { [f.key]: written }) ?? "", `${spec.key}/${f.key}`).not.toContain(f.label + ":");
          const bare = f.kind === "choice" ? OTHER_OPTION : [OTHER_OPTION];
          if (!(f.options ?? []).includes(OTHER_OPTION)) {
            expect(validateSpecField(f, bare, { allowOther: true }), `${spec.key}/${f.key}`).toBe(`${f.label}: اكتب ما تقصده في «أخرى»`);
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("the form's list of problems reads a written «أخرى» as answered, and names a bare one on its question", () => {
    const spec = PROJECT_TYPES.bathroom;
    const base = {
      spec, scope: "supplyAndInstall" as const, cityChosen: true, lat: null, lng: null, budgetMin: "", budgetMax: "",
      trades: ["سباكة"], details: "ترميم حمامين في شقة مسكونة مع تغيير السباكة", sitePhotos: [], inspiration: [],
      creating: true, rejects: () => null,
    };
    const answers = { bathroomCount: 2, propertyStatus: "مسكون حالياً", accessRoad: "شارع فرعي", startWindow: "خلال أسبوع", materialsBy: "على المقاول بالكامل" };
    const kind = fieldsFor(spec, "supplyAndInstall").find((f) => f.key === "propertyKind")!;
    const written = requestProblems({ ...base, specs: { ...answers, propertyKind: "أخرى: ملحق" } });
    expect(written.filter((p) => p.specKey === "propertyKind")).toEqual([]);
    const bare = requestProblems({ ...base, specs: { ...answers, propertyKind: OTHER_OPTION } });
    expect(bare.filter((p) => p.specKey === "propertyKind").map((p) => p.message)).toEqual([`${kind.label}: اكتب ما تقصده في «أخرى»`]);
  });

  it("the Dart's words and rules, word for word", () => {
    const dart = APP("lib/data/catalogue/spec_field.dart");
    expect(dart).toContain("const String kOtherOption = 'أخرى';");
    expect(dart).toContain(`const String kOtherPrefix = '${OTHER_PREFIX}';`);
    expect(dart).toContain(`const int kOtherTextMax = ${OTHER_TEXT_MAX};`);
    expect(dart).toContain("if (text.isEmpty) return '${field.label}: اكتب ما تقصده في «أخرى»';");
    expect(dart).toContain("if (text.length > kOtherTextMax) return '${field.label}: نص «أخرى» أطول من المسموح';");
    expect(dart).toContain("if (++others > 1) return '${field.label}: «أخرى» مرة واحدة فقط';");
    // Where it is allowed: the project form's checks, as the site's are.
    expect(APP("lib/data/projects/request_draft_rules.dart")).toContain("validateSpecField(field, value, allowOther: true);");
    expect(APP("lib/data/projects/project_schema.dart").split("validateSpecField(field, specs[field.key], allowOther: true);").length - 1).toBe(2);
    expect(SITE("lib/models/requestDraftRules.ts")).toContain("validateSpecField(field, value, { allowOther: true });");
    expect(SITE("lib/models/projectBrief.ts").split("validateSpecField(field, specs[field.key], { allowOther: true });").length - 1).toBe(2);
  });
});

describe("a choice question as the app draws it (spec_field_input.dart)", () => {
  it("folds Arabic letters typed either way, and matches every word of the query", () => {
    expect(searchFold("  إصلاحُ   المكيّفات ")).toBe("اصلاح المكيفات");
    expect(searchFold("مدرسة ومستشفى")).toBe("مدرسه ومستشفي");
    expect(searchFold("مؤسسة جزئي")).toBe("موسسه جزيي");
    expect(choiceMatches("تكييف مركزي", "مركزي تكييف")).toBe(true);
    expect(choiceMatches("تكييف مركزي", "")).toBe(true);
    expect(choiceMatches("تكييف مركزي", "سبليت")).toBe(false);
    expect(choiceMatches("أرضيات", "ارضيات")).toBe(true);
  });

  it("a chip shows while it matches and always while chosen; a plain «أخرى» is not drawn twice; none says where to go", () => {
    expect(choiceView(hasOther, [], "", true)).toEqual({ shown: ["تسريب"], none: false });
    expect(choiceView(hasOther, [], "", false)).toEqual({ shown: ["تسريب", OTHER_OPTION], none: false });
    const long = field({ options: ["تسريب", "انسداد", "كسر"] });
    expect(choiceView(long, ["كسر"], "تسر", true)).toEqual({ shown: ["تسريب", "كسر"], none: false });
    expect(choiceView(long, [], "زجاج", true)).toEqual({ shown: [], none: true });
    // The plain «أخرى» of the options is not a match for the form's own «أخرى».
    expect(choiceView(hasOther, [], "أخرى", true).none).toBe(true);
    expect(choiceView(hasOther, [], "أخرى", false).none).toBe(false);
  });

  it("a tap: a multi-choice adds or drops; a single one takes it, and the chosen chip clears only an optional answer", () => {
    expect(choiceTapped(many, true, ["مصعد"], "مسبح", true)).toEqual(["مصعد", "مسبح"]);
    expect(choiceTapped(many, true, ["مصعد", "مسبح"], "مصعد", false)).toEqual(["مسبح"]);
    expect(choiceTapped(one, false, ["عادي"], "لوكس", true)).toBe("لوكس");
    expect(choiceTapped(one, false, ["لوكس"], "لوكس", false)).toBeNull();
    expect(choiceTapped({ ...one, required: true }, false, ["لوكس"], "لوكس", false)).toBe("لوكس");
  });

  it("«أخرى» picked stores the bare answer until written; typing stores «أخرى: …» in the place of the one held", () => {
    expect(otherTapped(one, false, [], true, "")).toBe(OTHER_OPTION);
    expect(otherTapped(one, false, [], true, " رخام ")).toBe("أخرى: رخام");
    expect(otherTapped(one, false, ["أخرى: رخام"], false, "رخام")).toBeNull();
    expect(otherTapped({ ...one, required: true }, false, ["أخرى: رخام"], false, "رخام")).toBe(OTHER_OPTION);
    expect(otherTapped(many, true, ["مصعد"], true, "")).toEqual(["مصعد", OTHER_OPTION]);
    expect(otherTapped(many, true, ["مصعد", "أخرى: جيم"], false, "جيم")).toEqual(["مصعد"]);
    expect(otherBoxTyped(false, [OTHER_OPTION], "رخ")).toBe("أخرى: رخ");
    expect(otherBoxTyped(true, ["أخرى: ر", "مصعد"], "رخام")).toEqual(["مصعد", "أخرى: رخام"]);
    expect(otherBoxTyped(true, ["مصعد", "أخرى: ر"], "  ")).toEqual(["مصعد", OTHER_OPTION]);
    expect(storedOtherText(["مصعد", "أخرى: ساونا"])).toBe("ساونا");
    expect(storedOtherText("أخرى: رخام")).toBe("رخام");
    expect(storedOtherText("لوكس")).toBe("");
  });

  const draw = (f: SpecField, value: SpecValue | undefined, allowOther?: boolean) =>
    renderToStaticMarkup(createElement(SpecInput, { field: f, value, disabled: false, onChange: () => {}, allowOther }));

  it("THE «أخرى» CHIP IS THE LAST ONE, only where it is asked for; its box shows the stored words", () => {
    const asked = draw(one, undefined, true);
    expect(asked.lastIndexOf(">لوكس<")).toBeLessThan(asked.lastIndexOf(`>${OTHER_OPTION}<`));
    expect(asked.split(`>${OTHER_OPTION}<`).length - 1).toBe(1);
    expect(asked).not.toContain(SPEC_CHOICE_COPY.otherHint);
    expect(draw(one, undefined)).not.toContain(`>${OTHER_OPTION}<`);
    // A plain «أخرى» of the options is drawn once, as the form's own.
    expect(draw(hasOther, undefined, true).split(`>${OTHER_OPTION}<`).length - 1).toBe(1);
    const picked = draw(one, "أخرى: رخام", true);
    expect(picked).toContain(`placeholder="${SPEC_CHOICE_COPY.otherHint}"`);
    expect(picked).toContain('value="رخام"');
    expect(picked).toContain(`maxLength="${OTHER_TEXT_MAX}"`);
    expect(picked).toMatch(/aria-pressed="true"[^>]*>(?:(?!<button)[\s\S])*أخرى</);
    // The marketplace's form: no chip, and a stored «أخرى: …» opens no box.
    expect(draw(one, "أخرى: رخام")).not.toContain(SPEC_CHOICE_COPY.otherHint);
  });

  it("a «مطلوب» ad's question is optional: no «*», and a tapped chosen chip or «أخرى» clears it", () => {
    const must = field({ kind: "choice", label: "حالة العقار", options: ["جديد", "مستعمل"], required: true });
    const drawn = (optional: boolean) =>
      renderToStaticMarkup(createElement(SpecInput, { field: must, value: "جديد", disabled: false, onChange: () => {}, allowOther: true, optional }));
    expect(drawn(false)).toContain('<span class="text-danger"> *</span>');
    expect(drawn(true)).not.toContain('<span class="text-danger"> *</span>');
    expect(choiceTapped(must, false, ["جديد"], "جديد", false)).toBe("جديد");
    expect(choiceTapped({ ...must, required: false }, false, ["جديد"], "جديد", false)).toBeNull();
  });

  it("a retired option is drawn only while it is the stored answer, and is not counted toward the search", () => {
    const occupants = field({ kind: "choice", label: "السكن مخصص لـ", options: ["عزاب", "عوائل", "الجميع"] });
    const drawn = (value: SpecValue | undefined, retired: readonly string[]) =>
      renderToStaticMarkup(createElement(SpecInput, { field: occupants, value, disabled: false, onChange: () => {}, allowOther: true, retired }));
    expect(drawn(undefined, ["الجميع"])).not.toContain(">الجميع<");
    expect(drawn(undefined, ["الجميع"])).toContain(">عوائل<");
    expect(drawn("الجميع", ["الجميع"])).toContain(">الجميع<");
    expect(drawn(undefined, [])).toContain(">الجميع<");
    expect(choiceView(occupants, [], "", true, ["الجميع"]).shown).toEqual(["عزاب", "عوائل"]);
    expect(choiceView(occupants, ["الجميع"], "", true, ["الجميع"]).shown).toEqual(["عزاب", "عوائل", "الجميع"]);
    const long = field({ options: Array.from({ length: SEARCHABLE_CHOICES }, (_, i) => `خيار ${i}`) });
    const search = (value: SpecValue | undefined, retired: readonly string[]) =>
      renderToStaticMarkup(createElement(SpecInput, { field: long, value, disabled: false, onChange: () => {}, allowOther: true, retired }));
    expect(search(undefined, [])).toContain(`placeholder="${SPEC_CHOICE_COPY.search}"`);
    expect(search(undefined, ["خيار 0"])).not.toContain(SPEC_CHOICE_COPY.search);
    expect(search("خيار 0", ["خيار 0"])).toContain(`placeholder="${SPEC_CHOICE_COPY.search}"`);
  });

  it("a question of fifteen choices or more has the search box; a shorter one has none", () => {
    const options = Array.from({ length: SEARCHABLE_CHOICES }, (_, i) => `خيار ${i}`);
    expect(draw(field({ options }), undefined, true)).toContain(`placeholder="${SPEC_CHOICE_COPY.search}"`);
    expect(draw(field({ options: options.slice(1) }), undefined, true)).not.toContain(SPEC_CHOICE_COPY.search);
  });

  it("the Dart's words, and who asks for «أخرى»: the project form does, the marketplace's does not", () => {
    const input = APP("lib/ui/widgets/properties/spec_field_input.dart");
    expect(input).toContain(`const int kSearchableChoices = ${SEARCHABLE_CHOICES};`);
    expect(input).toContain(`hintText: '${SPEC_CHOICE_COPY.search}',`);
    expect(input).toContain(`widget.allowOther ? '${SPEC_CHOICE_COPY.noneOther}' : '${SPEC_CHOICE_COPY.none}',`);
    expect(input).toContain(`hintText: '${SPEC_CHOICE_COPY.otherHint}',`);
    expect(input).toContain("maxLength: kOtherTextMax,");
    // A «مطلوب» ad's questions are optional (the app's 1a511bdf): the star and the chips read `_required`.
    expect(input).toContain("bool get _required => widget.field.required && !widget.optional;");
    expect(input).toContain("widget.onChanged(on ? otherAnswer(_otherController.text) : (_required ? kOtherOption : null));");
    expect(input).toContain(": (_required ? option : null),");
    expect(input).toContain("if (_required)\n          Text(\n            ' *',");
    // A retired option is offered no more, unless it is the stored answer; the search counts what is drawn.
    expect(input).toContain("if (!(widget.allowOther && o == kOtherOption) && (!widget.field.retired.contains(o) || selected.contains(o))) o,");
    expect(input).toContain(".where((String o) => !widget.field.retired.contains(o) || selected.contains(o))");
    expect(input).toContain("if (widget.allowOther) _otherChip(multi: multi, selected: selected, picked: otherPicked),");
    expect(APP("lib/ui/pages/request_form_page.dart")).toMatch(/SpecFieldInput\([\s\S]{0,400}allowOther: true,/);
    expect(SITE("components/me/RequestForm.tsx")).toMatch(/<SpecInput\s+field=\{f\}\s+value=\{specs\[f\.key\]\}\s+disabled=\{busy\}\s+allowOther\s/);
    expect(APP("lib/ui/pages/listing_form_page.dart")).not.toContain("allowOther");
    expect(SITE("components/me/ListingForm.tsx")).not.toContain("allowOther");
  });
});
