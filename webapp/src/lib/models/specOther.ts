// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «أخرى» — the choice every select of the property and project forms ends with (the owner, 10 Nov 2026: "add other
 * with every select"), as `mobile-app/lib/data/catalogue/spec_field.dart` keeps it (the app's ccf2819b). It is not one
 * of a field's options and never was: the options are stored verbatim and are append-only, so «أخرى» is a reserved
 * answer the form adds, not a catalogue edit. specOther.test.ts holds each word and each rule to the Dart.
 */
import type { SpecField } from "@/lib/generated/propertySchema";

/** `kOtherOption`. */
export const OTHER_OPTION = "أخرى";

/** `kOtherPrefix`: what a chosen «أخرى» is stored as, then what the customer wrote («أخرى: عزل مائي»), so a page that
 *  prints the stored value prints the words, and the flat `specs` map keeps one entry per question. Bare
 *  [OTHER_OPTION] is the half-made answer: chosen, nothing written yet; held by the form and refused by the check. */
export const OTHER_PREFIX = "أخرى: ";

/** `kOtherTextMax`: the longest text after [OTHER_PREFIX], in the Dart's unit (`String.length`, UTF-16). */
export const OTHER_TEXT_MAX = 100;

/** `otherAnswer`: the stored answer for «أخرى» with [text] written after it; bare [OTHER_OPTION] while it is blank. */
export function otherAnswer(text: string): string {
  const t = text.trim();
  return t === "" ? OTHER_OPTION : `${OTHER_PREFIX}${t}`;
}

/** `isOtherAnswer`: whether [answer] is an «أخرى» answer, written or not. */
export const isOtherAnswer = (answer: unknown): answer is string =>
  typeof answer === "string" && (answer === OTHER_OPTION || answer.startsWith(OTHER_PREFIX));

/** `otherText`: what follows «أخرى: » in [answer] ('' when nothing does, or when it is not an «أخرى» answer). */
export const otherText = (answer: unknown): string =>
  typeof answer === "string" && answer.startsWith(OTHER_PREFIX) ? answer.slice(OTHER_PREFIX.length) : "";

/** `_otherProblem`: why an «أخرى» answer is not acceptable, or null when it is a written one within the ceiling. */
export function otherProblem(field: Pick<SpecField, "label">, answer: string): string | null {
  const text = otherText(answer).trim();
  if (text === "") return `${field.label}: اكتب ما تقصده في «أخرى»`;
  if (text.length > OTHER_TEXT_MAX) return `${field.label}: نص «أخرى» أطول من المسموح`;
  return null;
}
