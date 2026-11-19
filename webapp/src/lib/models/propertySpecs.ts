// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The property form's answers to its questions, checked as the app checks them: `validateSpecs` in
 * mobile-app/lib/data/properties/property_schema.dart, through the one `validateSpecField` both catalogues share
 * (`@/lib/models/projectBrief`, the port of spec_field.dart's), with «أخرى» allowed, as the form adds it to every choice
 * (the owner, 10 Nov 2026: "add other with every select"; property_form_page.dart's `allowOther: true`).
 *
 * Here rather than inside PropertyForm, so the rule is a function a test can call (propertySpecs.test.ts holds it to
 * the Dart).
 */
import { fieldsFor, MAX_SPEC_ENTRIES, type PropertyTypeSpec } from "@/lib/generated/propertySchema";
import { validateSpecField } from "@/lib/models/projectBrief";

/**
 * The first thing wrong with these answers, or null: the map's ceiling first (`kMaxSpecEntries`), then every question
 * of the type under the offer in the order the form asks them, one message, like every form here.
 */
export function validatePropertySpecs(
  spec: PropertyTypeSpec,
  offerKey: string,
  specs: Readonly<Record<string, unknown>>,
): string | null {
  if (Object.keys(specs).length > MAX_SPEC_ENTRIES) return "عدد المواصفات أكبر من المسموح";
  for (const field of fieldsFor(spec, offerKey)) {
    const problem = validateSpecField(field, specs[field.key], { allowOther: true });
    if (problem !== null) return problem;
  }
  return null;
}
