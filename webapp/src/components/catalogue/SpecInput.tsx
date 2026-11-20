// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useId, useState } from "react";
import { Chip } from "@/components/ui/Chip";
import { toLatinDigits } from "@/lib/digits";
import type { SpecField } from "@/lib/generated/propertySchema";
import { OTHER_OPTION, OTHER_TEXT_MAX, isOtherAnswer, otherAnswer, otherText } from "@/lib/models/specOther";

/**
 * One catalogue question, as a form control.
 *
 * Shared by both catalogues. They ask entirely different things — a villa's
 * floor count and an excavator's operating hours have nothing in common — but
 * a question has one shape, and a second structurally identical component
 * beside this one would be a second place for the `multiChoice` toggle to
 * behave differently.
 *
 * The Dart side made the same move for the same reason: `SpecField` lives in
 * `mobile-app/lib/data/catalogue/` so `SpecFieldInput` can render either
 * catalogue's questions.
 *
 * Controlled: the value is the parent's. A number field alone keeps what was typed, and shows it only while it
 * reads as the value the form holds (`shownNumber`), so «2.» can be typed on the way to «2.5» — a field that
 * re-drew `String(2)` on every key could never take a decimal point — and what is shown is never another answer
 * than the one submitted.
 *
 * `SpecField` is imported from the property schema, but the two generated
 * mirrors declare a structurally identical interface, so a listing's field
 * satisfies it. If they ever diverge, the drift tests fail first.
 */
export type SpecValue = string | number | boolean | string[];

/**
 * What a typed number field holds, as the app's SpecFieldInput reads it: a whole number for an `integer` field
 * (`int.tryParse`), any number for a `decimal` one (`num.tryParse`), null for nothing or for what does not read as
 * one. Arabic-Indic digits are folded first. A whole-number field takes digits only as it is typed (`specTyped`),
 * where the app's keyboard for it has no decimal point: a room count of 2.5 was sent from the site.
 */
export function parseSpecNumber(kind: SpecField["kind"], raw: string): number | null {
  const text = toLatinDigits(raw).trim();
  if (!text) return null;
  if (kind === "integer") return /^\d+$/.test(text) ? Number(text) : null;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/** What a number field keeps of a keystroke: digits, and the point for a `decimal` field. */
export function specTyped(kind: SpecField["kind"], raw: string): string {
  return toLatinDigits(raw).replace(kind === "integer" ? /[^0-9]/g : /[^0-9.]/g, "");
}

/** The text a number field shows: what was typed while it reads as the held value, else the held value. */
export function shownNumber(kind: SpecField["kind"], typed: string, value: SpecValue | undefined): string {
  const held = typeof value === "number" ? value : null;
  if (parseSpecNumber(kind, typed) === held) return typed;
  return held === null ? "" : String(held);
}

/** `kSearchableChoices`: a choice question this long is drawn with a search box above its chips (the app's f3fb2314,
 *  B6: «نوع النظام» has nineteen choices, «نوع العطل» sixteen, «نوع العمل» fifteen). Shorter questions have none. */
export const SEARCHABLE_CHOICES = 15;

/** The words around a choice question, the app's (spec_field_input.dart). */
export const SPEC_CHOICE_COPY = {
  search: "ابحث في الخيارات",
  none: "لا يوجد خيار بهذا الاسم",
  noneOther: "لا يوجد خيار بهذا الاسم — اختر «أخرى» واكتبه",
  otherHint: "اكتب ما تقصده",
} as const;

/** `searchFold`: Arabic letters people type either way made one (أ إ آ → ا, ة → ه, ى → ي, ؤ → و, ئ → ي), the short
 *  vowels and the tatweel gone, spaces folded — on both sides of the comparison. */
export const searchFold = (text: string): string =>
  text
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replaceAll("ة", "ه")
    .replaceAll("ى", "ي")
    .replaceAll("ؤ", "و")
    .replaceAll("ئ", "ي")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** `choiceMatches`: every word of [query] is in [option], after [searchFold]. An empty query matches everything. */
export function choiceMatches(option: string, query: string): boolean {
  const o = searchFold(option);
  return searchFold(query).split(" ").filter((w) => w !== "").every((w) => o.includes(w));
}

/** What a choice question draws for [query]: each option's chip while it matches, and always while it is chosen, so
 *  an answer never disappears from under the customer — a plain «أخرى» among the options is not drawn where the form
 *  adds its own (one «أخرى» chip, the last, with the box), nor a [retired] one unless it is the stored answer (the
 *  app's `offered`: it stays on screen so it can be seen and changed) — and whether nothing matches (`none`). */
export function choiceView(
  field: SpecField,
  selected: readonly string[],
  query: string,
  allowOther: boolean,
  retired: readonly string[] = [],
): { shown: string[]; none: boolean } {
  const options = (field.options ?? []).filter(
    (o) => !(allowOther && o === OTHER_OPTION) && (!retired.includes(o) || selected.includes(o)),
  );
  return {
    shown: options.filter((o) => selected.includes(o) || choiceMatches(o, query)),
    none: searchFold(query) !== "" && !options.some((o) => choiceMatches(o, query)),
  };
}

/** A chip of [option] tapped to [picked]: a multi-choice adds or drops it; a single one takes it, and tapping the
 *  chosen chip clears an optional answer while a required one keeps it. */
export function choiceTapped(
  field: SpecField,
  multi: boolean,
  selected: readonly string[],
  option: string,
  picked: boolean,
): SpecValue | null {
  if (multi) return picked ? [...selected, option] : selected.filter((x) => x !== option);
  return picked ? option : field.required ? option : null;
}

/** The «أخرى» chip tapped to [on], with [typed] in its box: picking it stores the bare answer until something is
 *  written (`otherAnswer`); a multi-choice holds one «أخرى» among its options. */
export function otherTapped(
  field: SpecField,
  multi: boolean,
  selected: readonly string[],
  on: boolean,
  typed: string,
): SpecValue | null {
  if (multi) return [...selected.filter((e) => !isOtherAnswer(e)), ...(on ? [otherAnswer(typed)] : [])];
  return on ? otherAnswer(typed) : field.required ? OTHER_OPTION : null;
}

/** The box under a chosen «أخرى» typed into: «أخرى: …», in the place of the one it held. */
export const otherBoxTyped = (multi: boolean, selected: readonly string[], raw: string): SpecValue =>
  multi ? [...selected.filter((e) => !isOtherAnswer(e)), otherAnswer(raw)] : otherAnswer(raw);

/** What the box under «أخرى» opens with: the words after «أخرى: » in what is stored. */
export function storedOtherText(value: SpecValue | undefined): string {
  if (Array.isArray(value)) return otherText(value.find((e) => isOtherAnswer(e)));
  return otherText(value);
}

/** The line under a question's label, as the app's `_heading()` draws [SpecField.hint]: a blank one draws nothing. */
export const specHintShown = (hint: string | null | undefined): string | null => (hint && hint.trim() ? hint : null);

/** No option retired: one shared empty list, so the default is the same array every render. */
const NONE_RETIRED: readonly string[] = [];

export function SpecInput({
  field,
  value,
  disabled,
  onChange,
  allowOther = false,
  hint,
  optional = false,
  retired = NONE_RETIRED,
}: {
  field: SpecField;
  value: SpecValue | undefined;
  disabled: boolean;
  onChange: (v: SpecValue | null) => void;
  /** Adds «أخرى» as the last choice of a choice or multi-choice question, with a box to say what it is (the owner,
   *  10 Nov 2026: "add other with every select"). The property and project forms pass it; the marketplace's does not,
   *  and its questions are as they were. */
  allowOther?: boolean;
  /** What the question asks, in a line under its label (the app's aedc0800 [SpecField.hint], drawn by
   *  spec_field_input.dart's `_heading()`): the property form passes its own (C's table); the project and goods
   *  catalogues have none yet. The control is described by it. */
  hint?: string;
  /** Every question answered or not as the customer likes, whatever the catalogue says (the app's `optional`): a
   *  «مطلوب» ad states what matters to a seeker and requires nothing, so it draws no «*», and a tapped chosen chip
   *  clears. The property form passes it for a «مطلوب» ad (the owner, 19 Nov 2026). */
  optional?: boolean;
  /** Options still valid in stored answers but never offered again (the app's `SpecField.retired`): not drawn, unless
   *  it is the stored answer. The property form passes its type's (propertyAsked.ts). */
  retired?: readonly string[];
}) {
  // Whether this question must be answered here (`_required`): the catalogue's word, unless the form asks nothing as
  // required. What the chips and the star read.
  const asked: SpecField = optional && field.required ? { ...field, required: false } : field;
  const said = specHintShown(hint);
  const id = useId();
  const hintId = `${id}-hint`;
  const describedBy = said ? hintId : undefined;
  // Under the label, in the faint small type of the form's own hints (`_heading()`: the label row, 2 under it the line);
  // the gap to the control moves from the label to it.
  const hintLine = said ? (
    <span id={hintId} data-hint="" className="mb-2 mt-0.5 block text-xs leading-relaxed text-ink-faint">
      {said}
    </span>
  ) : null;
  const label = (
    <span className={`${said ? "" : "mb-2 "}block text-sm font-bold text-ink-muted`}>
      {field.label}
      {asked.required && <span className="text-danger"> *</span>}
      {field.unit && (
        <span className="font-normal text-ink-faint"> ({field.unit})</span>
      )}
    </span>
  );
  // The number field's typed text (`shownNumber`); unused by the other kinds, and declared before any return.
  const [typed, setTyped] = useState(typeof value === "number" ? String(value) : "");
  // The box under a chosen «أخرى»: made once from what is stored and never reset from outside while the customer
  // types (the app's _otherController); the parent keeps the answer, this only edits it.
  const [other, setOther] = useState(() => storedOtherText(value));
  // The search over a long choice question: it filters what is drawn, never what is stored.
  const [query, setQuery] = useState("");
  const input =
    "w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent";

  if (field.kind === "boolean") {
    return (
      <label className="flex items-center justify-between gap-3 text-sm max-sm:min-h-11">
        {said ? (
          // The switch row's start edge is the heading: its label, and the line under it (the app's
          // `Expanded(child: _heading())`). The box is named by the label and described by the line.
          <span className="min-w-0">
            <span id={`${id}-label`} className="block font-semibold text-ink-muted">{field.label}</span>
            <span id={hintId} data-hint="" className="mt-0.5 block text-xs leading-relaxed text-ink-faint">
              {said}
            </span>
          </span>
        ) : (
          <span className="font-semibold text-ink-muted">{field.label}</span>
        )}
        <input
          type="checkbox"
          checked={value === true}
          disabled={disabled}
          aria-labelledby={said ? `${id}-label` : undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.checked)}
        />
      </label>
    );
  }
  if (field.kind === "choice" || field.kind === "multiChoice") {
    const multi = field.kind === "multiChoice";
    const selected = multi
      ? Array.isArray(value) ? value : []
      : typeof value === "string" ? [value] : [];
    // The answers that are «أخرى», written or not, are shown by one chip, not by a chip each.
    const otherPicked = allowOther && selected.some((e) => isOtherAnswer(e));
    // Counted as it always was (a listed «أخرى» included), less the retired options it no longer draws.
    const searchable =
      (field.options ?? []).filter((o) => !retired.includes(o) || selected.includes(o)).length >= SEARCHABLE_CHOICES;
    const { shown, none } = choiceView(field, selected, searchable ? query : "", allowOther, retired);
    return (
      <div className="sm:col-span-2">
        {label}
        {hintLine}
        {searchable && (
          <label className="relative mb-3 block">
            <span className="sr-only">{SPEC_CHOICE_COPY.search}</span>
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-ink-faint"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              dir="rtl"
              className={`${input} ps-10`}
              value={query}
              disabled={disabled}
              placeholder={SPEC_CHOICE_COPY.search}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        )}
        {searchable && none && (
          <p className="mb-3 text-xs text-ink-faint" style={{ animation: "fade-in var(--duration-medium) var(--ease-enter) both" }}>
            {allowOther ? SPEC_CHOICE_COPY.noneOther : SPEC_CHOICE_COPY.none}
          </p>
        )}
        <div role="group" aria-label={field.label} aria-describedby={describedBy} className="flex flex-wrap gap-2">
          {shown.map((o) => (
            <Chip
              key={o}
              pressed={selected.includes(o)}
              disabled={disabled}
              onPressedChange={(picked) => onChange(choiceTapped(asked, multi, selected, o, picked))}
            >
              {o}
            </Chip>
          ))}
          {allowOther && (
            <Chip
              pressed={otherPicked}
              disabled={disabled}
              onPressedChange={(on) => onChange(otherTapped(asked, multi, selected, on, other))}
            >
              {OTHER_OPTION}
            </Chip>
          )}
        </div>
        {otherPicked && (
          <input
            dir="rtl"
            className={`${input} mt-3`}
            style={{ animation: "enter-up var(--duration-medium) var(--ease-enter) both" }}
            maxLength={OTHER_TEXT_MAX}
            value={other}
            disabled={disabled}
            placeholder={SPEC_CHOICE_COPY.otherHint}
            aria-label={`${field.label}: ${OTHER_OPTION}`}
            onChange={(e) => {
              setOther(e.target.value);
              onChange(otherBoxTyped(multi, selected, e.target.value));
            }}
          />
        )}
      </div>
    );
  }
  const numeric = field.kind !== "text";
  return (
    <div>
      {label}
      {hintLine}
      <input
        className={input}
        aria-describedby={describedBy}
        dir={numeric ? "ltr" : "rtl"}
        inputMode={numeric ? (field.kind === "integer" ? "numeric" : "decimal") : undefined}
        maxLength={numeric ? 12 : 120}
        value={numeric ? shownNumber(field.kind, typed, value) : value === undefined ? "" : String(value)}
        disabled={disabled}
        onChange={(e) => {
          const raw = e.target.value;
          if (!numeric) return onChange(raw || null);
          const kept = specTyped(field.kind, raw);
          setTyped(kept);
          onChange(parseSpecNumber(field.kind, kept));
        }}
      />
    </div>
  );
}
