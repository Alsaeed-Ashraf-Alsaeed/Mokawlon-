// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { createContext, useContext, useId, useLayoutEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";
import { groupDigits } from "@/lib/models/boardFilters";
import { keepDigits } from "@/lib/digits";
import { BOARD_DRAWER } from "@/lib/models/boardWords";
import { ChevronDown, CloseIcon, PlaceIcon, TuneIcon } from "./icons";

/**
 * The pieces both drawers are built from, each the app's sheet's piece on the web: a section's title with its rule, a
 * block's title over its control, a pill that slides its highlight from the last choice to the new one, a radio row,
 * a pair of grouped-digit fields with the error under them, the counted «المزيد من الفلاتر» that opens itself when
 * something in it is applied, the «الكل / 1+ … 5+» steps, a switch, and the place field.
 */

const spring = { type: "spring", visualDuration: seconds(MEDIUM), bounce: 0.2 } as const;

/** «الفلترة», «الترتيب»: an accent title with a rule running out to the far edge. */
export function SectionTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center gap-2 text-accent">
      <span className="grid size-8 place-items-center rounded-xl bg-accent-soft">{icon}</span>
      <h3 className="text-[15px] font-extrabold">{children}</h3>
      <span aria-hidden="true" className="h-px flex-1 bg-linear-to-l from-line to-transparent" />
    </div>
  );
}

/** A block: its title, then its control. */
export function Block({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <motion.section layout="position" transition={spring} className="mb-6">
      <h4 className="mb-2.5 flex items-center gap-1.5 text-[13.5px] font-bold text-ink">
        <span className="text-ink-muted">{icon}</span>
        {title}
      </h4>
      {children}
    </motion.section>
  );
}

/** The quiet label over a sub-control («نطاق السعر», «أنواع سكني»). */
export const SubLabel = ({ children }: { children: React.ReactNode }) => (
  <p className="mb-2 text-[12px] font-semibold text-ink-muted">{children}</p>
);

const PillGroup = createContext<string>("");

/** A row of single-choice pills sharing one highlight that slides to the pill chosen. */
export function Pills({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const id = useId();
  return (
    <PillGroup.Provider value={id}>
      <div className={`flex flex-wrap gap-2 ${className}`}>{children}</div>
    </PillGroup.Provider>
  );
}

/** One choice: tinted and outlined when chosen, the highlight sliding in from the last one chosen; 44px tall under a
 *  finger on a phone, 40px under a pointer. */
export function Pill({
  selected,
  onClick,
  children,
  dir,
  grow = false,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
  dir?: "ltr";
  grow?: boolean;
}) {
  const group = useContext(PillGroup);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      dir={dir}
      className={`relative isolate min-h-11 rounded-full border px-4 py-2 text-[13px] sm:min-h-10 transition-[color,border-color,transform,scale] duration-(--duration-fast) active:scale-95 ${
        grow ? "flex-1" : ""
      } ${
        selected
          ? "border-accent font-bold text-accent"
          : "border-line bg-surface text-ink-muted hover:border-accent/40 hover:text-ink"
      }`}
    >
      {selected && (
        <motion.span
          layoutId={`${group}-on`}
          transition={spring}
          aria-hidden="true"
          className="absolute inset-0 -z-10 rounded-full bg-tint/70 ring-1 ring-accent/50"
        />
      )}
      <span className="block truncate">{children}</span>
    </button>
  );
}

/** An order, as a row with a radio mark: exactly one is always chosen. */
export function SortRow({
  selected,
  icon,
  title,
  onClick,
}: {
  selected: boolean;
  icon: React.ReactNode;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-start text-[14px] transition-[background-color,border-color,transform,scale] duration-(--duration-fast) active:scale-[0.99] ${
        selected
          ? "border-accent bg-accent-soft font-bold text-ink"
          : "border-line bg-surface text-ink-muted hover:border-accent/40"
      }`}
    >
      <span className={selected ? "text-accent" : "text-ink-faint"}>{icon}</span>
      <span className="flex-1">{title}</span>
      <span
        aria-hidden="true"
        className={`grid size-5 place-items-center rounded-full border-2 transition-colors duration-(--duration-fast) ${
          selected ? "border-accent" : "border-line"
        }`}
      >
        <motion.span
          initial={false}
          animate={{ scale: selected ? 1 : 0 }}
          transition={{ duration: seconds(FAST), ease: EASE.pop }}
          className="size-2.5 rounded-full bg-accent"
        />
      </span>
    </button>
  );
}

/**
 * A whole number typed and shown grouped — «1,250,000» — whatever digits the keyboard sends, refused past
 * [maxDigits] rather than clamped, the caret staying after the digit it followed (the app's
 * `GroupedDigitsFormatter`).
 */
export function groupedEdit(
  raw: string,
  caret: number,
  maxDigits: number,
): { text: string; caret: number } | null {
  let digits = keepDigits(raw);
  let before = keepDigits(raw.slice(0, Math.max(0, Math.min(caret, raw.length)))).length;
  const stripped = digits.replace(/^0+(?=\d)/, "");
  before -= digits.length - stripped.length;
  digits = stripped;
  if (digits.length > maxDigits) return null;
  if (digits === "") return { text: "", caret: 0 };
  const text = groupDigits(Number(digits));
  let at = 0;
  if (before > 0) {
    let seen = 0;
    at = text.length;
    for (let i = 0; i < text.length; i++) {
      if (text[i] !== ",") seen++;
      if (seen >= before) {
        at = i + 1;
        break;
      }
    }
  }
  return { text, caret: at };
}

/** One number field: left to right, grouped as typed, the unit inside its end. */
export function NumberField({
  value,
  onChange,
  placeholder,
  unit,
  maxDigits,
  invalid,
  label,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  unit?: string;
  maxDigits: number;
  invalid?: boolean;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (caret.current !== null && ref.current && document.activeElement === ref.current) {
      ref.current.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  });
  return (
    <div dir="ltr" className="relative min-w-0 flex-1">
      <input
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={label}
        aria-invalid={invalid || undefined}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          const next = groupedEdit(e.target.value, e.target.selectionEnd ?? e.target.value.length, maxDigits);
          if (next === null) {
            caret.current = Math.max(0, (e.target.selectionEnd ?? 1) - 1);
            onChange(value);
            return;
          }
          caret.current = next.caret;
          onChange(next.text);
        }}
        className={`h-12 w-full rounded-xl border bg-surface pe-14 ps-3.5 text-left text-[15px] tabular-nums text-ink outline-none transition-[border-color,box-shadow] duration-(--duration-fast) placeholder:text-ink-faint focus:ring-4 ${
          invalid
            ? "border-red-400 focus:border-red-500 focus:ring-red-500/10"
            : "border-line hover:border-accent/40 focus:border-accent focus:ring-accent/10"
        }`}
      />
      {unit && (
        <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-[12px] text-ink-faint">
          {unit}
        </span>
      )}
    </div>
  );
}

/** «من» and «إلى», the error under them when «من» is the larger. */
export function Span({
  min,
  max,
  onMin,
  onMax,
  unit,
  maxDigits,
  error,
  labels,
}: {
  min: string;
  max: string;
  onMin: (v: string) => void;
  onMax: (v: string) => void;
  unit: string;
  maxDigits: number;
  error: string | null;
  labels: [string, string];
}) {
  return (
    <div>
      <div className="flex items-center gap-2.5" dir="rtl">
        <NumberField value={min} onChange={onMin} placeholder={BOARD_DRAWER.from} unit={unit} maxDigits={maxDigits}
          invalid={error !== null} label={labels[0]} />
        <span aria-hidden="true" className="h-px w-3 shrink-0 bg-line" />
        <NumberField value={max} onChange={onMax} placeholder={BOARD_DRAWER.to} unit={unit} maxDigits={maxDigits}
          invalid={error !== null} label={labels[1]} />
      </div>
      <AnimatePresence initial={false}>
        {error && (
          <motion.p
            key="error"
            role="alert"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: seconds(FAST), ease: EASE.enter }}
            className="mt-2 text-[12.5px] font-medium text-red-700"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

/** A count in the accent: what a closed section holds, what a button applies. */
export const Badge = ({ n }: { n: number }) => (
  <motion.span
    key={n}
    initial={{ scale: 0.5 }}
    animate={{ scale: 1 }}
    transition={{ duration: seconds(FAST), ease: EASE.pop }}
    className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-extrabold tabular-nums text-white"
  >
    {n}
  </motion.span>
);

/** «المزيد من الفلاتر»: counted, chevron turning, its content rising in. */
export function MoreSection({
  title,
  applied,
  open,
  onToggle,
  children,
}: {
  title: string;
  applied: number;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <motion.section layout="position" transition={spring}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={id}
        className="flex w-full items-center gap-2 rounded-2xl py-3 text-start text-accent transition-transform duration-(--duration-fast) active:scale-[0.99]"
      >
        <span className="grid size-8 place-items-center rounded-xl bg-accent-soft">
          <TuneIcon size={17} />
        </span>
        <span className="text-[15px] font-extrabold">{title}</span>
        {applied > 0 && <Badge n={applied} />}
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={spring}
          className="ms-auto text-ink-muted"
        >
          <ChevronDown size={20} />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={id}
            key="more"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6, transition: { duration: seconds(FAST) } }}
            transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
            className="pt-3"
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}

/**
 * «الكل», then the steps — 1+ … 5+ unless the type counts otherwise (a hotel's rooms 10+ … 50+, «حتى 3», «الأرضي»):
 * «at least», as G1 reads rooms, bathrooms and floors, or «at most» with [label]; a number past the steps, applied
 * before, shown, so it can be seen and changed.
 */
export function CountSteps({
  value,
  onChange,
  steps = [1, 2, 3, 4, 5],
  label = (n) => `${n}+`,
  ltr = true,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  steps?: readonly number[];
  label?: (n: number) => string;
  ltr?: boolean;
}) {
  const dir = ltr ? "ltr" : undefined;
  return (
    <Pills>
      <Pill selected={value === null} onClick={() => onChange(null)}>
        {BOARD_DRAWER.all}
      </Pill>
      {steps.map((n) => (
        <Pill key={n} selected={value === n} onClick={() => onChange(n)} dir={dir}>
          {label(n)}
        </Pill>
      ))}
      {value !== null && !steps.includes(value) && (
        <Pill selected onClick={() => onChange(null)} dir={dir}>
          {label(value)}
        </Pill>
      )}
    </Pills>
  );
}

/**
 * One choice among several that may all be on — «المزايا»' yes/no questions, a question's options (any of those
 * picked matches): its own mark, empty or drawn with a check, so turning one on moves nothing beside it.
 */
export function ToggleChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border ps-3 pe-4 py-2 text-[13px] transition-[color,border-color,background-color,box-shadow,transform,scale] duration-(--duration-fast) active:scale-95 sm:min-h-10 ${
        on
          ? "border-accent bg-tint/70 font-bold text-accent ring-1 ring-accent/50"
          : "border-line bg-surface text-ink-muted hover:border-accent/40 hover:text-ink"
      }`}
    >
      <span
        aria-hidden="true"
        className={`grid size-4 shrink-0 place-items-center rounded-full border transition-[background-color,border-color] duration-(--duration-fast) ${
          on ? "border-accent bg-accent text-white" : "border-line bg-surface"
        }`}
      >
        {on && (
          <svg className="check-draw" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
        )}
      </span>
      <span className="truncate">{children}</span>
    </button>
  );
}

/** A switch whose knob slides — «التوصيل متوفر فقط». */
export function Toggle({
  on,
  onChange,
  icon,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex w-full items-center gap-3 rounded-2xl py-2 text-start transition-transform duration-(--duration-fast) active:scale-[0.99]"
    >
      <span className="text-ink-muted">{icon}</span>
      <span className="flex-1 text-[14px] font-bold text-ink">{label}</span>
      <span
        aria-hidden="true"
        className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors duration-(--duration-fast) ${
          on ? "justify-end bg-accent" : "justify-start bg-line"
        }`}
      >
        <motion.span layout transition={spring} className="size-5 rounded-full bg-white shadow-sm" />
      </span>
    </button>
  );
}

/** «الموقع»: the place as the board names it, a tap opening the picker; «×» back to every place. */
export function PlaceField({
  label,
  set,
  onOpen,
  onClear,
}: {
  label: string;
  set: boolean;
  onOpen: () => void;
  onClear: () => void;
}) {
  return (
    <div
      className={`flex min-h-12 items-center gap-1 rounded-2xl border ps-3.5 pe-1.5 transition-[border-color,background-color] duration-(--duration-fast) ${
        set ? "border-accent bg-accent-soft/70" : "border-line bg-surface hover:border-accent/40"
      }`}
    >
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2 self-stretch py-2.5 text-start">
        <span className="text-accent">
          <PlaceIcon size={19} />
        </span>
        <span className={`truncate text-[14px] ${set ? "font-bold text-ink" : "text-ink-muted"}`}>{label}</span>
      </button>
      {set ? (
        <button
          type="button"
          onClick={onClear}
          title={BOARD_DRAWER.everyPlace}
          aria-label={BOARD_DRAWER.everyPlace}
          className="grid size-9 place-items-center rounded-full text-ink-muted max-sm:size-11 transition-[background-color,transform,scale] duration-(--duration-fast) hover:bg-white/80 active:scale-90"
        >
          <CloseIcon size={17} />
        </button>
      ) : (
        <button type="button" onClick={onOpen} tabIndex={-1} aria-hidden="true" className="grid size-9 place-items-center text-ink-faint max-sm:size-11">
          <ChevronDown size={18} />
        </button>
      )}
    </div>
  );
}
