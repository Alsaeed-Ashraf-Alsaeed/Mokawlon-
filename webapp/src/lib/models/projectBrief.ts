// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Validation for a project brief's `specs`, ported from
 * `validateSpecField` / `validateProjectSpecs` in
 * `mobile-app/lib/data/catalogue/spec_field.dart` and
 * `mobile-app/lib/data/projects/project_schema.dart`.
 *
 * Here rather than inside `RequestForm` because a rule only a form knows is a
 * rule nothing can test — the same reasoning that moved the marketplace's two
 * answer folds out of `ListingForm` and into the model. `project.test.ts` pins
 * the catalogue's shape; this is pinned by `projectBrief.test.ts` against the
 * exact Arabic the Dart produces, because those strings are what people have
 * learned to read and the phone and the browser must say the same thing about
 * the same answer.
 */
import type { SpecField } from "@/lib/generated/propertySchema";
import {
  MAX_PROJECT_SPEC_ENTRIES,
  fieldsFor,
  type ProjectScope,
  type ProjectTypeSpec,
} from "@/lib/generated/projectSchema";
import { isOtherAnswer, otherProblem } from "@/lib/models/specOther";

export type SpecAnswers = Record<string, unknown>;

/** `specAnswerMissing`: an empty string is a field tabbed through, and an empty
 *  list is a multi-choice nobody ticked. Treating either as an answer is how a
 *  required question passes with nothing in it. */
export function answerMissing(v: unknown): boolean {
  return (
    v === undefined ||
    v === null ||
    (typeof v === "string" && v.trim() === "") ||
    (Array.isArray(v) && v.length === 0)
  );
}

/** The one problem with this answer, or null. Mirrors `validateSpecField`.
 *
 *  [allowOther] is true only for the property and project catalogues, whose forms add «أخرى» to every choice
 *  (specOther.ts): a choice may then be «أخرى: …» as well as one of its options, and a multi-choice may hold one such
 *  entry among them. The marketplace catalogue leaves it false and is exactly as strict as before. */
export function validateSpecField(
  field: SpecField,
  value: unknown,
  { allowOther = false }: { allowOther?: boolean } = {},
): string | null {
  if (answerMissing(value)) {
    return field.required ? `أدخل ${field.label}` : null;
  }
  switch (field.kind) {
    case "integer":
    case "decimal": {
      const n = typeof value === "number" ? value : Number(String(value));
      if (!Number.isFinite(n)) return `${field.label}: أدخل رقمًا صحيحًا`;
      if (field.min !== undefined && n < field.min) {
        return `${field.label}: أقل قيمة ${field.min}`;
      }
      if (field.max !== undefined && n > field.max) {
        return `${field.label}: أعلى قيمة ${field.max}`;
      }
      return null;
    }
    case "choice": {
      // A field's own options come first: a few questions already list a plain «أخرى» among them, and that stays a
      // good answer as it always was.
      const options = field.options ?? [];
      if (typeof value === "string" && options.includes(value)) return null;
      if (allowOther && isOtherAnswer(value)) return otherProblem(field, value);
      return `${field.label}: اختر من القائمة`;
    }
    case "multiChoice": {
      if (!Array.isArray(value)) return `${field.label}: اختر من القائمة`;
      const options = field.options ?? [];
      let others = 0;
      for (const v of value) {
        if (typeof v === "string" && options.includes(v)) continue;
        if (allowOther && isOtherAnswer(v)) {
          if (++others > 1) return `${field.label}: «أخرى» مرة واحدة فقط`;
          const problem = otherProblem(field, v);
          if (problem !== null) return problem;
        } else {
          return `${field.label}: اختر من القائمة`;
        }
      }
      return null;
    }
    case "boolean":
      if (typeof value !== "boolean") return `${field.label}: قيمة غير صالحة`;
      return null;
    case "text":
      if (typeof value !== "string" || value.length > 500) {
        return `${field.label}: نص أطول من المسموح`;
      }
      return null;
    default:
      return null;
  }
}

/** The one problem with these answers, or null. Mirrors `validateProjectSpecs`. */
export function validateProjectSpecs(
  spec: ProjectTypeSpec,
  scope: ProjectScope,
  specs: SpecAnswers,
): string | null {
  if (Object.keys(specs).length > MAX_PROJECT_SPEC_ENTRIES) {
    return "عدد المواصفات أكبر من المسموح";
  }
  for (const field of fieldsFor(spec, scope)) {
    if (hiddenFollowUp(field, specs)) continue;
    const problem = validateSpecField(field, specs[field.key], { allowOther: true });
    if (problem !== null) return problem;
  }
  // The one rule no single field can see. Checked after the loop so a
  // field-level problem is still reported first — it is the one the customer is
  // looking at.
  if (!answerMissing(specs.hardDeadline) && specs.startWindow === "غير محدد") {
    return "حدد موعد البدء قبل تحديد موعد نهائي";
  }
  return null;
}

/** One section's problems only. The app gates a step at a time; the site shows
 *  all six at once, but the two must agree on what counts as a problem. */
export function validateProjectSpecsSection(
  spec: ProjectTypeSpec,
  scope: ProjectScope,
  specs: SpecAnswers,
  sectionIndex: number,
  sections: { fields: SpecField[] }[],
): string | null {
  const section = sections[sectionIndex];
  if (!section) return null;
  for (const field of section.fields) {
    if (hiddenFollowUp(field, specs)) continue;
    const problem = validateSpecField(field, specs[field.key], { allowOther: true });
    if (problem !== null) return problem;
  }
  return null;
}

/** Whether [field] follows a yes/no question (`whenTrue`) not answered yes (`_hiddenFollowUp`, project_schema.dart): the
 *  form does not draw it and does not send it (`requestSpecsToSend`), so it is not checked either. Only `true` is a yes:
 *  «نعم» is stored as a boolean, and anything else — false, nothing, a string — leaves the follow-up unasked. */
export const hiddenFollowUp = (field: SpecField & { whenTrue?: string | null }, specs: SpecAnswers): boolean =>
  field.whenTrue != null && specs[field.whenTrue] !== true;
