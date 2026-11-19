// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The property form's hints, drawn (the owner, 19 Nov 2026, first-hand: «add hints below each field to describe what
 * the field does»; the app's aedc0800). The words are `@/lib/models/propertyHints`'; these three draw them where
 * property_form_page.dart does:
 *
 * - `FieldHeading`: a field's label and, under it, its line in the faint small type (`_label(text, hint)`);
 * - `ChosenLine`: what the picked type or offer means, under its chips (`_chosenLine`), a small tinted line that reads
 *   as the answer to the choice just made; the caller keys it on the choice, so a new pick rises in afresh;
 * - `SpecQuestion`: one catalogue question (G's SpecInput, «أخرى» ending every choice) with its line.
 */
import type { ReactNode } from "react";
import { SpecInput, type SpecValue } from "@/components/catalogue/SpecInput";
import type { SpecField } from "@/lib/generated/propertySchema";

const HINT = "text-xs leading-relaxed text-ink-faint";

/** A label, and its line under it. `htmlFor` makes it the label of that control, whose `aria-describedby` is `hintId`. */
export function FieldHeading({
  children,
  hint,
  htmlFor,
  hintId,
  className = "",
}: {
  children: ReactNode;
  hint?: string | null;
  htmlFor?: string;
  hintId?: string;
  className?: string;
}) {
  const name = "block text-sm font-bold text-ink-muted";
  return (
    <div className={`mb-2 ${className}`.trim()}>
      {htmlFor ? (
        <label className={name} htmlFor={htmlFor}>
          {children}
        </label>
      ) : (
        <p className={name}>{children}</p>
      )}
      {hint ? (
        <p id={hintId} data-hint="" className={`mt-0.5 ${HINT}`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** The line under the type chips (`name="type"`) or the offer chips (`name="offer"`). */
export function ChosenLine({ name, children }: { name: "type" | "offer"; children: string }) {
  return (
    <p
      data-chosen={name}
      aria-live="polite"
      className="rise-in mt-2.5 rounded-xl border-s-2 border-accent/40 bg-tint/35 px-3 py-2 text-xs leading-relaxed text-ink-muted"
    >
      {children}
    </p>
  );
}

/**
 * One question of the specs step, «أخرى» ending every choice (`allowOther: true`), and its line. SpecInput draws the
 * label and the control and takes no line of its own yet, so the line is drawn under the question until it does
 * (C-NEXT.md «For G»: a `hint` drawn under the label, as SpecFieldInput's `_heading()` does). A choice question spans
 * the step's two columns, as SpecInput's own choice block does.
 */
export function SpecQuestion({
  field,
  hint,
  value,
  disabled,
  onChange,
  optional = false,
  retired,
}: {
  field: SpecField;
  hint: string | undefined;
  value: SpecValue | undefined;
  disabled: boolean;
  onChange: (v: SpecValue | null) => void;
  /** A «مطلوب» ad's question: nothing required, no «*» (SpecInput's `optional`). */
  optional?: boolean;
  /** The question's retired options under this type (propertyAsked.ts): offered no more. */
  retired?: readonly string[];
}) {
  const wide = field.kind === "choice" || field.kind === "multiChoice";
  return (
    <div data-question={field.key} className={wide ? "sm:col-span-2" : undefined}>
      <SpecInput
        field={field}
        value={value}
        disabled={disabled}
        onChange={onChange}
        allowOther
        optional={optional}
        retired={retired}
      />
      {hint ? (
        <p data-hint="" className={`mt-1.5 ${HINT}`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
