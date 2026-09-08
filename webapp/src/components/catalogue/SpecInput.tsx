// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import type { SpecField } from "@/lib/generated/propertySchema";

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
 * Controlled: it holds no copy of the value. A local copy is how a field ends
 * up showing one answer while the form submits another.
 *
 * `SpecField` is imported from the property schema, but the two generated
 * mirrors declare a structurally identical interface, so a listing's field
 * satisfies it. If they ever diverge, the drift tests fail first.
 */
export type SpecValue = string | number | boolean | string[];

export function SpecInput({
  field,
  value,
  disabled,
  onChange,
}: {
  field: SpecField;
  value: SpecValue | undefined;
  disabled: boolean;
  onChange: (v: SpecValue | null) => void;
}) {
  const label = (
    <span className="mb-2 block text-sm font-bold text-ink-muted">
      {field.label}
      {field.required && <span className="text-red-600"> *</span>}
      {field.unit && (
        <span className="font-normal text-ink-faint"> ({field.unit})</span>
      )}
    </span>
  );
  const input =
    "w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent";

  if (field.kind === "boolean") {
    return (
      <label className="flex items-center justify-between gap-3 text-sm">
        <span className="font-semibold text-ink-muted">{field.label}</span>
        <input
          type="checkbox"
          checked={value === true}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
      </label>
    );
  }
  if (field.kind === "choice") {
    return (
      <div>
        {label}
        <select
          className={input}
          value={typeof value === "string" ? value : ""}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value || null)}
        >
          <option value="">—</option>
          {(field.options ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </div>
    );
  }
  if (field.kind === "multiChoice") {
    const selected = Array.isArray(value) ? value : [];
    return (
      <div className="sm:col-span-2">
        {label}
        <div className="flex flex-wrap gap-2">
          {(field.options ?? []).map((o) => {
            const active = selected.includes(o);
            return (
              <button
                key={o}
                type="button"
                disabled={disabled}
                className={`rounded-pill border px-3 py-1 text-xs transition-colors ${
                  active
                    ? "border-accent bg-accent text-white"
                    : "border-line bg-surface text-ink-muted"
                }`}
                onClick={() =>
                  onChange(
                    active
                      ? selected.filter((x) => x !== o)
                      : [...selected, o],
                  )
                }
              >
                {o}
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  const numeric = field.kind !== "text";
  return (
    <div>
      {label}
      <input
        className={input}
        dir={numeric ? "ltr" : "rtl"}
        inputMode={numeric ? "decimal" : undefined}
        maxLength={numeric ? 12 : 120}
        value={value === undefined ? "" : String(value)}
        disabled={disabled}
        onChange={(e) => {
          const raw = e.target.value;
          if (!numeric) return onChange(raw || null);
          const cleaned = raw.replace(/[^0-9.]/g, "");
          if (!cleaned) return onChange(null);
          const n = Number(cleaned);
          onChange(Number.isFinite(n) ? n : null);
        }}
      />
    </div>
  );
}
