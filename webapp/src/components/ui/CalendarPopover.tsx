// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import {
  addMonths, calendarDay, canStep, clampDay, dayLabel, dayWords, escapeCloses, gridKey, inRange, monthGrid, monthLabel, monthOf,
  monthSlide, monthStep, opensOn, outside, partsOf, placePopover, popoverMotion, sameMonth, weekHeader,
  type Day, type PopoverSide,
} from "./calendar";

/**
 * A day picker: a trigger that says the day (or «اختر اليوم»), and under it a month to pick from — the site's twin of the
 * app's `showDatePicker` behind the milestone sheet's «من» and «إلى» (milestone_sheets.dart `_pick`).
 *
 * The same days as the app's: it opens on the day picked, else `opensOn` (the start, for «إلى»), else today, held inside
 * [min, max], and offers nothing outside them. Like the app's picker it does not refuse an end before the start — the form's
 * check does, on send. One web idiom replaces the app's dialog: a press on a day picks it and closes the month (no «تم» to
 * confirm), and the trigger says the new day at once; Escape, or a press anywhere else, leaves the day as it was.
 *
 * The month is a top-layer popover (`popover="manual"`), so a sheet's scrolling body or its sliding transform never clips
 * it, yet it stays INSIDE this component in the document: a sheet or dialog around it keeps Tab in its loop through the
 * month, and Escape here closes only the month (`escapeCloses` stops it before the sheet's `useModal` hears it). It
 * arrives on the `soft` spring from a touch smaller, a month slides along the reading direction, and reduced motion fades.
 *
 * On a phone the days and the arrows are 44px, for a finger, in a 21rem card (seven 44px columns inside its padding, six
 * 44px weeks); from sm they are 40px and 36px in 19.5rem, as drawn.
 *
 * The keyboard is WAI-ARIA's date grid, right to left (`gridKey`): ArrowLeft the next day, Up/Down a week, Home/End the
 * row, PageUp/PageDown a month (a year with Shift), Enter or Space picks, Escape closes; one day is in the Tab order.
 */

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The arrows' names: Flutter's Arabic Material words for its picker's arrows (MaterialLocalizationAr previousMonthTooltip,
 *  nextMonthTooltip), what the app's picker says. */
export const CALENDAR_WORDS = { previous: "الشهر السابق", next: "الشهر التالي", placeholder: "اختر اليوم" } as const;

export interface CalendarProps {
  /** The day shown as picked ('' for none). */
  value: Day | "";
  /** Today, ringed (the milestone sheet passes Riyadh's, `riyadhDay()`). */
  today: Day;
  /** The day the month opens on: its month is shown and its button is the one Tab reaches. */
  initial: Day;
  /** The first and last days offered; the days past them cannot be picked or reached, and the arrows stop. */
  min?: Day;
  max?: Day;
  /** A day pressed, or Enter/Space on the focused one. */
  onChoose: (day: Day) => void;
  /** Escape in the grid when nothing around it has taken it (the popover takes it first). */
  onEscape?: () => void;
  /** Focus the opening day once drawn (the popover's opening). */
  autoFocus?: boolean;
  /** The words above the month (the app's picker heading: «تاريخ البداية», «تاريخ النهاية»). */
  heading?: ReactNode;
}

/** The month grid alone: its heading, the arrows, the week's letters and six weeks of days. */
export function Calendar({ value, today, initial, min, max, onChoose, onEscape, autoFocus = false, heading }: CalendarProps) {
  const reduced = !!useReducedMotion();
  const [focused, setFocused] = useState<Day>(initial);
  const [step, setStep] = useState<-1 | 0 | 1>(0);
  const wantFocus = useRef(autoFocus);
  const grid = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const month = monthOf(focused);
  const picked = calendarDay(value);
  const slide = monthSlide(reduced);

  // A key that moved the focus (or the opening) puts it on the day's button once that month is drawn.
  useEffect(() => {
    if (!wantFocus.current) return;
    wantFocus.current = false;
    grid.current?.querySelector<HTMLButtonElement>(`[data-month="${month}"] [data-day="${focused}"]`)?.focus({ preventScroll: true });
  }, [focused, month]);

  const go = (to: Day, byKey: boolean) => {
    setStep(monthStep(focused, to));
    if (byKey) wantFocus.current = true;
    setFocused(to);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const act = gridKey(focused, e, { min, max });
    if (!act) return;
    e.preventDefault();
    if ("move" in act) go(act.move, true);
    else if ("choose" in act) onChoose(focused);
    else onEscape?.();
  };

  const arrow = (dir: -1 | 1) => {
    const can = canStep(month, dir, min, max);
    return (
      <button
        type="button"
        aria-label={dir < 0 ? CALENDAR_WORDS.previous : CALENDAR_WORDS.next}
        disabled={!can}
        onClick={() => go(clampDay(addMonths(focused, dir), min, max), false)}
        className="focus-ring grid size-11 place-items-center rounded-full text-ink-muted sm:size-9 transition-[background-color,color,transform,scale] duration-fast hover:bg-accent-soft hover:text-accent active:scale-90 disabled:pointer-events-none disabled:opacity-35"
      >
        {/* Right to left: the earlier month points right, the later one left. */}
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d={dir < 0 ? "m9 6 6 6-6 6" : "m15 6-6 6 6 6"} />
        </svg>
      </button>
    );
  };

  return (
    <div className="select-none">
      {heading && <p className="px-1.5 text-xs font-bold text-ink-muted">{heading}</p>}
      <div className="mt-1 flex items-center justify-between gap-2 ps-1.5">
        <p id={titleId} aria-live="polite" className="text-[15px] font-extrabold text-ink">
          {monthLabel(month)}
        </p>
        <div className="flex items-center gap-0.5">
          {arrow(-1)}
          {arrow(1)}
        </div>
      </div>
      <div ref={grid} role="grid" aria-labelledby={titleId} onKeyDown={onKeyDown} className="mt-2">
        <div role="row" className="grid grid-cols-7">
          {weekHeader().map((h) => (
            <div key={h.weekday} role="columnheader" aria-label={h.name} className="grid h-8 place-items-center text-xs font-bold text-ink-faint">
              <span aria-hidden="true">{h.letter}</span>
            </div>
          ))}
        </div>
        {/* Six weeks always, so a month never changes the grid's height; the one leaving slides out over it. */}
        <div className="relative h-66 overflow-hidden sm:h-60">
          <AnimatePresence initial={false} custom={step}>
            <MonthRows
              key={month}
              month={month}
              step={step}
              slide={slide}
              focused={focused}
              picked={picked}
              today={today}
              min={min}
              max={max}
              onChoose={onChoose}
              onFocusDay={(day) => day !== focused && setFocused(day)}
            />
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

/** One month's six weeks; the month leaving is inert and hidden from a reader while it slides away. */
function MonthRows({
  month, step, slide, focused, picked, today, min, max, onChoose, onFocusDay,
}: {
  month: Day;
  step: number;
  slide: ReturnType<typeof monthSlide>;
  focused: Day;
  picked: Day | null;
  today: Day;
  min?: Day;
  max?: Day;
  onChoose: (day: Day) => void;
  onFocusDay: (day: Day) => void;
}) {
  const present = useIsPresent();
  return (
    <motion.div
      role="rowgroup"
      data-month={month}
      custom={step}
      variants={slide}
      initial="enter"
      animate="center"
      exit="exit"
      aria-hidden={present ? undefined : true}
      inert={!present}
      className="absolute inset-0 grid grid-rows-6"
    >
      {monthGrid(month).map((week) => (
        <div key={week[0]} role="row" className="grid grid-cols-7">
          {week.map((day) =>
            sameMonth(day, month) ? (
              <div key={day} role="gridcell" aria-selected={day === picked ? true : undefined} className="grid place-items-center">
                <button
                  type="button"
                  data-day={day}
                  tabIndex={day === focused ? 0 : -1}
                  disabled={!inRange(day, min, max)}
                  aria-label={dayLabel(day)}
                  aria-current={day === today ? "date" : undefined}
                  onClick={() => onChoose(day)}
                  onFocus={() => onFocusDay(day)}
                  className={dayClass(day === picked, day === today)}
                >
                  {partsOf(day).date}
                </button>
              </div>
            ) : (
              <div key={day} role="gridcell" />
            ),
          )}
        </div>
      ))}
    </motion.div>
  );
}

/** A day's look: picked on the brand's green, today ringed, the rest tinted under the pointer; out of range, faded. */
export function dayClass(picked: boolean, today: boolean): string {
  const base =
    "focus-ring grid size-11 place-items-center rounded-full text-sm tabular-nums sm:size-10 transition-[background-color,color,box-shadow,transform,scale] duration-fast active:scale-90 disabled:cursor-not-allowed disabled:text-ink-faint/45 disabled:active:scale-100";
  if (picked) return `${base} bg-accent font-extrabold text-white shadow-glow`;
  if (today) return `${base} font-extrabold text-accent ring-1 ring-inset ring-accent/55 hover:bg-accent-soft disabled:ring-0`;
  return `${base} text-ink hover:bg-accent-soft hover:text-accent disabled:hover:bg-transparent`;
}

export interface CalendarPopoverProps {
  /** The day picked, `YYYY-MM-DD`, or '' for none. */
  value: Day | "";
  /** A day picked: the form keeps it (and clears the dates' refusal, as the app's `_pick` does). */
  onChange: (day: Day) => void;
  /** Today (Riyadh's, `riyadhDay()`): ringed, and where an empty picker opens. */
  today: Day;
  /** Where the month opens when nothing is picked yet: the start, for «إلى» (the app's `?? _starts`). */
  opensOn?: Day | "";
  /** The days offered: the app's first/last, today ∓ (kMilestoneDaysAway − 10). */
  min?: Day;
  max?: Day;
  /** The month's name for a reader and its heading: the app's helpText, «تاريخ البداية» / «تاريخ النهاية». */
  heading: string;
  /** The trigger's small word: «من» / «إلى». */
  label: ReactNode;
  /** The trigger's words with no day: «اختر اليوم». */
  placeholder?: string;
  /** The dates are refused: the trigger's border turns red, and `describedBy` names the sentence that says why. */
  invalid?: boolean;
  describedBy?: string;
  /** While the form sends. */
  disabled?: boolean;
  /** A hidden input of this name carries the day in a form. */
  name?: string;
  /** How the trigger says a day: «12 ديسمبر 2026» (the sheet's dayButtonWords) by default. */
  format?: (day: Day) => string;
  id?: string;
  className?: string;
}

/** The trigger and its month. */
export function CalendarPopover({
  value, onChange, today, opensOn: fallback, min, max, heading, label, placeholder = CALENDAR_WORDS.placeholder,
  invalid = false, describedBy, disabled = false, name, format = dayWords, id, className,
}: CalendarPopoverProps) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ top: number; left: number; side: PopoverSide } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const reduced = !!useReducedMotion();
  const picked = calendarDay(value);

  const close = useCallback((refocus: boolean) => {
    if (refocus) trigger.current?.focus({ preventScroll: true });
    setOpen(false);
  }, []);

  // Open: into the top layer, placed by its trigger before the first paint and again on every scroll and resize; Escape
  // stopped here; a press or a focus outside it closes it. Closed: hidden once its exit has played (onExitComplete).
  useIsoLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    showPanel(el);
    const update = () => {
      const t = trigger.current, p = panel.current;
      if (!t || !p) return;
      const r = t.getBoundingClientRect();
      setPlace(placePopover(
        { left: r.left, top: r.top, width: r.width, height: r.height },
        { width: p.offsetWidth, height: p.offsetHeight },
        { width: document.documentElement.clientWidth, height: window.innerHeight },
      ));
    };
    update();
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    const onKey = (e: globalThis.KeyboardEvent) => escapeCloses(e, () => close(true));
    const onPress = (e: PointerEvent) => {
      if (outside(e.target, [panel.current, trigger.current])) close(false);
    };
    const onLeave = (e: FocusEvent) => {
      if (outside(e.relatedTarget, [panel.current, trigger.current])) close(false);
    };
    window.addEventListener("resize", later);
    window.addEventListener("scroll", later, true);
    el.addEventListener("keydown", onKey);
    el.addEventListener("focusout", onLeave);
    document.addEventListener("pointerdown", onPress, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", later);
      window.removeEventListener("scroll", later, true);
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("focusout", onLeave);
      document.removeEventListener("pointerdown", onPress, true);
    };
  }, [open, close]);

  const side = place?.side ?? "below";
  return (
    <div className={`relative ${className ?? ""}`}>
      <button
        ref={trigger}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onClick={() => (open ? close(false) : setOpen(true))}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={[
          "relative block w-full rounded-xl border px-3.5 py-2.5 text-start outline-none transition-[border-color,box-shadow,transform,scale] duration-fast active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60",
          "focus-visible:border-accent focus-visible:shadow-[0_0_0_3px_rgba(48,101,67,0.14)]",
          open ? "border-accent shadow-[0_0_0_3px_rgba(48,101,67,0.14)]" : invalid ? "border-danger" : "border-line hover:border-accent/45",
        ].join(" ")}
      >
        {/* The glyph rides on the label's line, so the day below has the whole width («23 نوفمبر 2026» whole at 390). */}
        <span className="flex items-center justify-between gap-2 text-xs text-ink-muted">
          {label}
          <svg aria-hidden="true" className={`shrink-0 transition-colors duration-fast ${open ? "text-accent" : "text-ink-faint"}`} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
            <path d="M3.5 10h17M8 3v4M16 3v4" />
          </svg>
        </span>
        <span className={`mt-0.5 block truncate text-sm font-bold ${picked ? "text-ink" : "text-ink-faint"}`}>
          {picked ? format(picked) : placeholder}
        </span>
      </button>
      {name && <input type="hidden" name={name} value={picked ?? ""} />}
      <div
        ref={panel}
        id={panelId}
        popover="manual"
        role="dialog"
        aria-label={heading}
        style={{ position: "fixed", top: place?.top ?? 0, left: place?.left ?? 0, right: "auto", bottom: "auto", margin: 0 }}
        className="z-[90] overflow-visible border-0 bg-transparent p-0 text-ink"
      >
        <AnimatePresence onExitComplete={() => hidePanel(panel.current)}>
          {open && (
            <PanelBody key="month" side={side} reduced={reduced}>
              <Calendar
                value={value}
                today={today}
                initial={opensOn({ value, fallback, today, min, max })}
                min={min}
                max={max}
                heading={heading}
                autoFocus
                onChoose={(day) => {
                  onChange(day);
                  close(true);
                }}
                onEscape={() => close(true)}
              />
            </PanelBody>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/** The month's card: it grows from its trigger's corner; while it leaves it takes no press and no focus. */
function PanelBody({ side, reduced, children }: { side: PopoverSide; reduced: boolean; children: ReactNode }) {
  const present = useIsPresent();
  return (
    <motion.div
      {...popoverMotion(reduced, side)}
      inert={!present}
      style={{ transformOrigin: side === "below" ? "top right" : "bottom right" }}
      className="w-[21rem] max-w-[calc(100vw-2rem)] rounded-[22px] sm:w-[19.5rem] bg-surface p-3.5 shadow-overlay ring-1 ring-line/70"
    >
      {children}
    </motion.div>
  );
}

/** Into the top layer, where the browser has one (every current one); elsewhere the panel stands fixed where it is placed. */
function showPanel(el: HTMLElement) {
  try {
    if (typeof el.showPopover === "function" && !el.matches(":popover-open")) el.showPopover();
  } catch {
    /* no top layer here: the fixed panel shows as it is */
  }
}

function hidePanel(el: HTMLElement | null) {
  try {
    if (el && typeof el.hidePopover === "function" && el.matches(":popover-open")) el.hidePopover();
  } catch {
    /* already gone */
  }
}
