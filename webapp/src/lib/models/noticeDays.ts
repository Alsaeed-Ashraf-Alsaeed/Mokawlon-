// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The inbox's day headers, as the app's (mobile-app/lib/ui/widgets/notifications/arabic_relative_time.dart `arabicDayLabel`,
// `dayBucket`, and notifications_page.dart's `_buildList`, which puts a header above each calendar day of a newest-first
// list). The app counts days on the phone's clock; the site counts them in Riyadh, on the server and in the browser alike, so
// both draw the same headers whatever zone each runs in. The Kingdom keeps no daylight saving: Riyadh is UTC+3 all year.

const RIYADH_MS = 3 * 60 * 60 * 1000;

/** arabic_relative_time.dart `_weekdays`, Monday first (`DateTime.weekday` 1 = Monday .. 7 = Sunday). */
export const ARABIC_WEEKDAYS = ["الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"] as const;
/** `_months`. */
export const ARABIC_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"] as const;

/** The calendar day of `ms` in Riyadh, as a UTC midnight (so days subtract to whole days). */
function riyadhDay(ms: number): Date {
  const r = new Date(ms + RIYADH_MS);
  return new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth(), r.getUTCDate()));
}

/** `dayBucket`: a stable key for grouping notifications into calendar days. */
export function dayBucket(ms: number): number {
  const d = riyadhDay(ms);
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}

/** `arabicWeekday`. */
export const arabicWeekday = (day: Date): string => ARABIC_WEEKDAYS[(day.getUTCDay() + 6) % 7];

/** `arabicFullDate`: «12 مارس 2026». */
export const arabicFullDate = (day: Date): string => `${day.getUTCDate()} ${ARABIC_MONTHS[day.getUTCMonth()]} ${day.getUTCFullYear()}`;

/** `arabicDayLabel`: «اليوم», «أمس», a weekday name within the last week, then «12 مارس 2026» — by whole calendar days. */
export function arabicDayLabel(ms: number, now: number = Date.now()): string {
  const day = riyadhDay(ms);
  const daysAgo = Math.round((riyadhDay(now).getTime() - day.getTime()) / 86_400_000);
  if (daysAgo <= 0) return "اليوم";
  if (daysAgo === 1) return "أمس";
  if (daysAgo < 7) return arabicWeekday(day);
  return arabicFullDate(day);
}

/** `_buildList`'s rows: a header whenever the calendar day changes down a newest-first list, then the item. */
export function withDayHeaders<T>(items: readonly T[], at: (item: T) => number | null, now: number = Date.now()):
  ({ kind: "day"; label: string; key: number } | { kind: "item"; item: T })[] {
  const out: ({ kind: "day"; label: string; key: number } | { kind: "item"; item: T })[] = [];
  let current: number | null = null;
  for (const item of items) {
    const ms = at(item);
    if (ms !== null) {
      const bucket = dayBucket(ms);
      if (bucket !== current) {
        current = bucket;
        out.push({ kind: "day", label: arabicDayLabel(ms, now), key: bucket });
      }
    }
    out.push({ kind: "item", item });
  }
  return out;
}
