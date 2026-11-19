// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The calendar's decisions, as plain functions (no React, no DOM), the way `logic.ts` holds the other primitives': the
 * month as six weeks from Saturday, the day a picker opens on, where each key moves, which months the arrows may reach,
 * where the popover stands, and how it arrives. `CalendarPopover.tsx` is the wiring around them.
 *
 * A day is the wire's `YYYY-MM-DD` (the milestone sheet's `Day`), counted on UTC midnights so no time zone moves it.
 *
 * What the app does (milestone_sheets.dart `_pick`, the milestone sheet's «من» and «إلى»): Flutter's `showDatePicker` in
 * `Locale('ar')`, which opens on the day picked, else (for «إلى») the start, else today, held inside the days offered —
 * today ∓ (kMilestoneDaysAway − 10) for BOTH pickers. The picker itself does not refuse an end before the start: the sheet's
 * `_check` does, when it is sent (`dates_reversed`). Its week starts on Saturday (intl's `ar` FIRSTDAYOFWEEK 5, which
 * Material reads as firstDayOfWeekIndex 6) under the narrow weekday letters intl gives `ar`.
 */
import { EASE, FAST, MEDIUM, SPRING, seconds } from "@/lib/motion";
import { ARABIC_MONTHS, ARABIC_WEEKDAYS } from "@/lib/models/noticeDays";
import type { Box } from "./logic";

/** A calendar day as the wire writes it, `YYYY-MM-DD`. */
export type Day = string;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A UTC midnight for y-m-d, years under 100 included (Date.UTC would read 99 as 1999); months and days may overflow. */
function utc(y: number, m: number, d: number): Date {
  const at = new Date(0);
  at.setUTCFullYear(y, m - 1, d);
  return at;
}

/** The day of a UTC midnight. */
export const dayOf = (at: Date): Day =>
  `${String(at.getUTCFullYear()).padStart(4, "0")}-${String(at.getUTCMonth() + 1).padStart(2, "0")}-${String(at.getUTCDate()).padStart(2, "0")}`;

/** `wire` when it is a day that is on the calendar (no 31 April), else null. */
export function calendarDay(wire: unknown): Day | null {
  if (typeof wire !== "string") return null;
  const m = DAY.exec(wire);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const at = utc(y, mo, d);
  return at.getUTCFullYear() === y && at.getUTCMonth() === mo - 1 && at.getUTCDate() === d ? wire : null;
}

/** A day's year, month (1–12) and date. */
export function partsOf(day: Day): { year: number; month: number; date: number } {
  const [year, month, date] = day.split("-").map(Number);
  return { year, month, date };
}

/** `day` moved by `n` calendar days. */
export function addDays(day: Day, n: number): Day {
  const { year, month, date } = partsOf(day);
  return dayOf(utc(year, month, date + n));
}

/** The number of days in a month (1–12) of a year, 29 February in a leap year. */
export const daysInMonth = (year: number, month: number): number => utc(year, month + 1, 0).getUTCDate();

/** `day` moved by `n` months, its date held to the new month's last day (31 January + 1 month = the end of February). */
export function addMonths(day: Day, n: number): Day {
  const { year, month, date } = partsOf(day);
  const first = utc(year, month + n, 1);
  const y = first.getUTCFullYear(), m = first.getUTCMonth() + 1;
  return dayOf(utc(y, m, Math.min(date, daysInMonth(y, m))));
}

/** The first of `day`'s month. */
export const monthOf = (day: Day): Day => `${day.slice(0, 8)}01`;

/** The weekday of a day: 0 Sunday … 6 Saturday. */
export const weekdayOf = (day: Day): number => {
  const { year, month, date } = partsOf(day);
  return utc(year, month, date).getUTCDay();
};

/** The week's first day, 0 Sunday … 6 Saturday: Saturday, as the app's picker in Arabic. */
export const FIRST_WEEKDAY = 6;

/** The weekday letters intl gives `ar` (NARROWWEEKDAYS), Sunday first: what the app's picker heads its columns with. */
export const WEEKDAY_LETTERS = ["ح", "ن", "ث", "ر", "خ", "ج", "س"] as const;

/** A weekday's full name (0 Sunday … 6 Saturday), from the app's `_weekdays` (Monday first). */
export const weekdayName = (weekday: number): string => ARABIC_WEEKDAYS[(weekday + 6) % 7];

/** The seven column heads in the order the week is drawn: its letter, and its full name for a reader. */
export function weekHeader(first: number = FIRST_WEEKDAY): { letter: string; name: string; weekday: number }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const weekday = (first + i) % 7;
    return { letter: WEEKDAY_LETTERS[weekday], name: weekdayName(weekday), weekday };
  });
}

/**
 * The month that holds `day`, as six weeks of seven days from the week's first day: the days of the months either side
 * fill the first and last rows. Always six rows, so the grid never changes height between months.
 */
export function monthGrid(day: Day, first: number = FIRST_WEEKDAY): Day[][] {
  const start = monthOf(day);
  const lead = (weekdayOf(start) - first + 7) % 7;
  const from = addDays(start, -lead);
  return Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(from, w * 7 + d)));
}

/** Whether `day` lies in the month that holds `month`. */
export const sameMonth = (day: Day, month: Day): boolean => day.slice(0, 7) === month.slice(0, 7);

/** Whether `day` is inside [min, max], either end open when not given. Days compare as text: `YYYY-MM-DD` sorts. */
export const inRange = (day: Day, min?: Day, max?: Day): boolean => !(min && day < min) && !(max && day > max);

/** `day` held inside [min, max]. */
export function clampDay(day: Day, min?: Day, max?: Day): Day {
  if (min && day < min) return min;
  if (max && day > max) return max;
  return day;
}

/**
 * The day a picker opens on: the day picked, else the fallback (the start, for «إلى»), else today, held inside the days
 * offered — the app's `(start ? _starts : _ends) ?? (start ? null : _starts) ?? today`, then its clamp to first/last.
 * A value that is no calendar day counts as none.
 */
export function opensOn({ value, fallback, today, min, max }: { value?: Day | ""; fallback?: Day | ""; today: Day; min?: Day; max?: Day }): Day {
  return clampDay(calendarDay(value) ?? calendarDay(fallback) ?? today, min, max);
}

/** Whether the arrow toward the month `step` away from `month`'s may be pressed: that month holds a day in range. */
export function canStep(month: Day, step: -1 | 1, min?: Day, max?: Day): boolean {
  const to = monthOf(addMonths(monthOf(month), step));
  const last = addDays(addMonths(to, 1), -1);
  return !(min && last < min) && !(max && to > max);
}

/** What a key does in the grid: move the focus to a day, choose the focused day, close, or nothing of ours. */
export type GridAction = { move: Day } | { choose: true } | { close: true } | null;

/**
 * A key in the day grid (WAI-ARIA's date grid, in a right-to-left document): ArrowLeft is the NEXT day — the arrow points
 * where reading goes — and ArrowRight the day before; Up and Down a week; Home and End the row's ends; PageUp and PageDown a
 * month, a year with Shift; Enter and Space choose; Escape closes. The focus never leaves [min, max].
 */
export function gridKey(
  focused: Day,
  e: { key: string; shiftKey?: boolean },
  { rtl = true, first = FIRST_WEEKDAY, min, max }: { rtl?: boolean; first?: number; min?: Day; max?: Day } = {},
): GridAction {
  const to = (day: Day): GridAction => ({ move: clampDay(day, min, max) });
  const column = (weekdayOf(focused) - first + 7) % 7;
  switch (e.key) {
    case "ArrowLeft":
      return to(addDays(focused, rtl ? 1 : -1));
    case "ArrowRight":
      return to(addDays(focused, rtl ? -1 : 1));
    case "ArrowDown":
      return to(addDays(focused, 7));
    case "ArrowUp":
      return to(addDays(focused, -7));
    case "Home":
      return to(addDays(focused, -column));
    case "End":
      return to(addDays(focused, 6 - column));
    case "PageUp":
      return to(addMonths(focused, e.shiftKey ? -12 : -1));
    case "PageDown":
      return to(addMonths(focused, e.shiftKey ? 12 : 1));
    case "Enter":
    case " ":
      return inRange(focused, min, max) ? { choose: true } : null;
    case "Escape":
      return { close: true };
    default:
      return null;
  }
}

/** Which way the month moved: 1 to a later month, -1 to an earlier one, 0 within the month. */
export const monthStep = (from: Day, to: Day): -1 | 0 | 1 => (monthOf(to) > monthOf(from) ? 1 : monthOf(to) < monthOf(from) ? -1 : 0);

/** «نوفمبر 2026», the month the grid shows (the app's month names, Western digits as the site writes every figure). */
export function monthLabel(day: Day): string {
  const { year, month } = partsOf(day);
  return `${ARABIC_MONTHS[month - 1]} ${year}`;
}

/** «12 ديسمبر 2026»: a day as the milestone sheet's day buttons say it (dayButtonWords). */
export function dayWords(day: Day): string {
  const { year, month, date } = partsOf(day);
  return `${date} ${ARABIC_MONTHS[month - 1]} ${year}`;
}

/** «السبت 12 ديسمبر 2026»: a day as a reader hears it in the grid. */
export const dayLabel = (day: Day): string => `${weekdayName(weekdayOf(day))} ${dayWords(day)}`;

// ---- The popover -----------------------------------------------------------------------------------------------------------

export type PopoverSide = "below" | "above";

/**
 * Where the popover stands: under its trigger, its reading-start edge on the trigger's (the right, in this document), held
 * `gutter` px inside the window; above the trigger when it does not fit below and does above; else on the roomier side,
 * held inside the window as far as it goes.
 */
export function placePopover(
  trigger: Box,
  panel: { width: number; height: number },
  viewport: { width: number; height: number },
  { gutter = 16, gap = 8, rtl = true }: { gutter?: number; gap?: number; rtl?: boolean } = {},
): { top: number; left: number; side: PopoverSide } {
  const startEdge = rtl ? trigger.left + trigger.width - panel.width : trigger.left;
  const left = Math.max(gutter, Math.min(startEdge, viewport.width - gutter - panel.width));
  const below = trigger.top + trigger.height + gap;
  const above = trigger.top - gap - panel.height;
  if (below + panel.height <= viewport.height - gutter) return { top: below, left, side: "below" };
  if (above >= gutter) return { top: above, left, side: "above" };
  const roomBelow = viewport.height - gutter - below;
  const roomAbove = trigger.top - gap - gutter;
  if (roomBelow >= roomAbove) return { top: Math.max(gutter, Math.min(below, viewport.height - gutter - panel.height)), left, side: "below" };
  return { top: Math.max(gutter, above), left, side: "above" };
}

/**
 * How the popover arrives: from a touch smaller, drifting a few pixels from its trigger, on the `soft` spring (one gentle
 * settle, as a toast arrives). Reduced motion keeps only the fade, as every sheet and dialog does.
 */
export function popoverMotion(reduced: boolean, side: PopoverSide = "below") {
  if (reduced) {
    return { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: seconds(FAST) } };
  }
  const drift = side === "below" ? -6 : 6;
  return {
    initial: { opacity: 0, scale: 0.96, y: drift },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: { opacity: 0, scale: 0.97, y: drift / 2, transition: { duration: seconds(FAST), ease: EASE.exit } },
    transition: SPRING.soft,
  };
}

/** How far a month travels as it slides in or out. */
export const MONTH_TRAVEL = 28;

/**
 * A month sliding along the reading direction: a later month (step 1) enters from the reading END — the left, in this
 * document — and the one it replaces leaves toward the start; an earlier month the other way. Reduced motion fades.
 */
export function monthSlide(reduced: boolean, rtl = true) {
  const sign = rtl ? -1 : 1;
  const transition = { duration: seconds(MEDIUM), ease: EASE.emphasized };
  if (reduced) {
    return {
      enter: () => ({ opacity: 0 }),
      center: { opacity: 1, x: 0, transition: { duration: seconds(FAST) } },
      exit: () => ({ opacity: 0, transition: { duration: seconds(FAST) } }),
    };
  }
  return {
    enter: (step: number) => ({ opacity: 0, x: step * sign * MONTH_TRAVEL }),
    center: { opacity: 1, x: 0, transition },
    exit: (step: number) => ({ opacity: 0, x: -step * sign * MONTH_TRAVEL, transition }),
  };
}

// ---- The keyboard outside the grid ---------------------------------------------------------------------------------------

/**
 * Escape in the open popover closes it and goes no further: the event is stopped where the popover is, so a sheet or dialog
 * around it (whose `useModal` hears Escape on the document) stays open. Any other key is left alone. True when it closed.
 */
export function escapeCloses(e: { key: string; preventDefault(): void; stopPropagation(): void }, close: () => void): boolean {
  if (e.key !== "Escape") return false;
  e.preventDefault();
  e.stopPropagation();
  close();
  return true;
}

/** Whether a press or a focus landing on `target` is outside every one of `parts` (the panel and its trigger). */
export const outside = (target: unknown, parts: ReadonlyArray<{ contains(node: unknown): boolean } | null | undefined>): boolean =>
  target !== null && target !== undefined && parts.every((p) => !p || !p.contains(target));
