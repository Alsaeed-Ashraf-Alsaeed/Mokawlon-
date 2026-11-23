// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * An offer's terms in words, the same on the sheet that sends them and on every card that shows them: the app's
 * `mobile-app/lib/ui/widgets/quotes/quote_terms.dart` (the owner, 20-21 Nov 2026, «تقديم عرض سعر»; plan
 * PLAN-offer-form.md §1.2, §4, §5) and `quoteDay` (service_application_model.dart). Riyadh calendar days as the API writes
 * them (YYYY-MM-DD), the period «من 1 ديسمبر إلى 31 ديسمبر», the days counted, and when a milestone ends. Every day here
 * is a string compared as a string, and the arithmetic runs on midnight UTC alone, so no browser's zone moves a day.
 */
import { arabicCount } from "@/lib/arabicCount";
import { arabicMonth } from "@/lib/models/projectMilestones";

/** «يوم واحد», «يومان», «5 أيام», «21 يومًا» (`quoteDaysLabel`). */
export const quoteDaysLabel = (n: number): string => arabicCount(n, { one: "يوم واحد", two: "يومان", few: "أيام", many: "يومًا" });

/** A calendar day as the API writes it, or '' for anything else, a day that is not on the calendar included (`quoteDay`). */
export function quoteDay(v: unknown): string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return "";
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || quoteDayOf(d) !== v ? "" : v;
}

/** [day] as a date at midnight UTC, the only clock the arithmetic below uses (`quoteDate`). */
export const quoteDate = (day: string): Date => new Date(`${day}T00:00:00Z`);

/** [d] as YYYY-MM-DD, read in UTC (`quoteDayOf`). */
export const quoteDayOf = (d: Date): string =>
  `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;

/** Today in Riyadh (UTC+3 all year): the day the server's checks count from (`riyadhToday`). */
export const riyadhToday = (now: Date = new Date()): string => quoteDayOf(new Date(now.getTime() + 3 * 3600_000));

/** [day] moved by [days] (`quoteDayPlus`). */
export const quoteDayPlus = (day: string, days: number): string => quoteDayOf(new Date(quoteDate(day).getTime() + days * 86400_000));

/** How many days a period holds, both ends included (0501's duration_days; `quotePeriodDays`). */
export const quotePeriodDays = (from: string, to: string): number =>
  Math.round((quoteDate(to).getTime() - quoteDate(from).getTime()) / 86400_000) + 1;

/** «1 ديسمبر», with the year where it is not [today]'s (`quoteDayLabel`). */
export function quoteDayLabel(day: string, today: string): string {
  const d = quoteDate(day);
  const dm = `${d.getUTCDate()} ${arabicMonth(d.getUTCMonth() + 1)}`;
  return d.getUTCFullYear() === quoteDate(today).getUTCFullYear() ? dm : `${dm} ${d.getUTCFullYear()}`;
}

/** «من 1 ديسمبر إلى 31 ديسمبر»: the sheet's summary line, the offer's sentence in the price talk (`quotePeriodLabel`). */
export const quotePeriodLabel = (from: string, to: string, today: string): string =>
  `من ${quoteDayLabel(from, today)} إلى ${quoteDayLabel(to, today)}`;

/** The offer's period with its days, «من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا», or '' for an offer with none
 *  (`quotePeriodWithDays`). */
export function quotePeriodWithDays(a: { startsOn: string; endsOn: string }, today: string): string {
  if (a.startsOn === "" || a.endsOn === "") return "";
  const period = quotePeriodLabel(a.startsOn, a.endsOn, today);
  const days = quotePeriodDays(a.startsOn, a.endsOn);
  return days > 0 ? `${period} · ${quoteDaysLabel(days)}` : period;
}

/** Beside a date the hire moved (0503): «نُقل إلى هذا التاريخ لأن العرض قُبل في 10 ديسمبر» (`offerMovedHint`). */
export const offerMovedHint = (hiredOn: string, today: string): string =>
  `نُقل إلى هذا التاريخ لأن العرض قُبل في ${quoteDayLabel(hiredOn, today)}`;

/** When a milestone ends, as its row says it: «حتى 15 ديسمبر»; for one filed before the end dates, its days; '' where it
 *  says neither (`stageEndLabel`). */
export function stageEndLabel(s: { endsOn?: string; durationDays: number }, today: string): string {
  if (s.endsOn) return `حتى ${quoteDayLabel(s.endsOn, today)}`;
  return s.durationDays > 0 ? quoteDaysLabel(s.durationDays) : "";
}
