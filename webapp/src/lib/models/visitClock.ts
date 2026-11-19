// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The site visit's picker on Riyadh's clock, whatever zone the browser is in.
 *
 * The card SAYS a visit's time in Riyadh (SiteVisitCard's MOMENT, as the app's `formatVisitMoment` does) and SENDS it as
 * an instant, UTC with its Z. Its `datetime-local` input has no zone of its own: written and read with the browser's
 * clock, a contractor in Cairo who picks 4:30 PM sends 5:30 PM Riyadh, and the card then tells both sides 5:30. So the
 * input is written and read as Riyadh's wall clock too, and «tomorrow» and the last day are Riyadh's days.
 *
 * Saudi Arabia keeps UTC+3 all year (no summer time), so a wall time reads back with a fixed `+03:00`.
 */
const WALL = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Riyadh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function wall(d: Date): { y: number; m: number; day: number; h: string; min: string } {
  const parts = WALL.formatToParts(d);
  const part = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? "00";
  return { y: Number(part("year")), m: Number(part("month")), day: Number(part("day")), h: part("hour"), min: part("minute") };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** `datetime-local`'s value for an instant, as Riyadh's wall clock: `YYYY-MM-DDTHH:mm`. */
export function riyadhInputValue(d: Date): string {
  const w = wall(d);
  return `${w.y}-${pad(w.m)}-${pad(w.day)}T${w.h}:${w.min}`;
}

/** The instant a `datetime-local` value names, read as Riyadh's wall clock; an Invalid Date for anything else. */
export function fromRiyadhInput(when: string): Date {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when) ? new Date(`${when}:00+03:00`) : new Date(Number.NaN);
}

/** An instant from a Riyadh calendar day and hour, the day free to overflow its month as `Date.UTC`'s does. */
const riyadhAt = (y: number, monthIndex: number, day: number, hour: number): Date => new Date(Date.UTC(y, monthIndex, day, hour - 3));

/** The picker's bounds, on Riyadh's calendar: its first offer is tomorrow at 10:00; it reaches four months out, to the
 *  start of that day. */
export function visitWindow(now: Date): { tomorrow: Date; maxDay: Date } {
  const w = wall(now);
  return { tomorrow: riyadhAt(w.y, w.m - 1, w.day + 1, 10), maxDay: riyadhAt(w.y, w.m - 1 + 4, w.day, 0) };
}
