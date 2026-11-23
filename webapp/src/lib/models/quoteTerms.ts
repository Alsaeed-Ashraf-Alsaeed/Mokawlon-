// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// An offer's terms in words, the same on the sheet that sends them and on every card that shows them (the owner, 20-21 Nov
// 2026, «تقديم عرض سعر»; plan phone/PLAN-offer-form.md §1.2, §4, §5): the Riyadh calendar days the API writes, the period
// «من 1 ديسمبر إلى 31 ديسمبر», the days counted, and when a milestone ends. The app's quote_terms.dart (ff3b3cf67,
// a86f48bd7), word for word. Pure: no React.
import { arabicCount } from "@/lib/arabicCount";
import { ARABIC_MONTHS } from "./noticeDays";
import { hasPeriod, stageHasEnd, type Application, type ProposedStage } from "./application";

// A calendar day as the API writes one, or '' for anything else (the app's `quoteDay`): defined beside the model that reads
// the API's days, so the model need not import this file back; re-exported here where the sheet and the cards look for it.
export { quoteDay } from "./application";

/** «يوم واحد», «يومان», «5 أيام», «21 يومًا». */
export const quoteDaysLabel = (n: number): string => arabicCount(n, { one: "يوم واحد", two: "يومان", few: "أيام", many: "يومًا" });

// ---- Days: Riyadh calendar days as the API writes them, YYYY-MM-DD -------------------------------------------------------

/** `day` (YYYY-MM-DD) as a date at midnight UTC, the only clock the arithmetic below uses. */
export const quoteDate = (day: string): Date =>
  new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))));

/** `d` as YYYY-MM-DD. */
export const quoteDayOf = (d: Date): string =>
  `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;

/** Today in Riyadh (UTC+3 all year), YYYY-MM-DD: the day the server's checks count from. */
export const riyadhToday = (now: Date = new Date()): string => quoteDayOf(new Date(now.getTime() + 3 * 3_600_000));

/** `day` moved by `days`. */
export const quoteDayPlus = (day: string, days: number): string => quoteDayOf(new Date(quoteDate(day).getTime() + days * 86_400_000));

/** How many days a period holds, both ends included (0501's duration_days). */
export const quotePeriodDays = (from: string, to: string): number =>
  Math.round((quoteDate(to).getTime() - quoteDate(from).getTime()) / 86_400_000) + 1;

/** «1 ديسمبر», with the year where it is not `today`'s. */
export function quoteDayLabel(day: string, today: string): string {
  const d = quoteDate(day);
  const dm = `${d.getUTCDate()} ${ARABIC_MONTHS[d.getUTCMonth()]}`;
  return d.getUTCFullYear() === quoteDate(today).getUTCFullYear() ? dm : `${dm} ${d.getUTCFullYear()}`;
}

// ---- The offer's period and its milestones' ends, as the cards say them (plan §4, §5) --------------------------------------

/** «من 1 ديسمبر إلى 31 ديسمبر»: the sheet's summary line, the offer's sentence in the price talk. */
export const quotePeriodLabel = (from: string, to: string, today: string): string =>
  `من ${quoteDayLabel(from, today)} إلى ${quoteDayLabel(to, today)}`;

/** The offer's period with its days, «من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا», or '' for an offer with none (its period
 *  waits for the visit, or it was filed before the period, 0501, and its length is its days alone). */
export function quotePeriodWithDays(a: Pick<Application, "startsOn" | "endsOn">, today: string): string {
  if (!hasPeriod(a)) return "";
  const period = quotePeriodLabel(a.startsOn, a.endsOn, today);
  const days = quotePeriodDays(a.startsOn, a.endsOn);
  return days > 0 ? `${period} · ${quoteDaysLabel(days)}` : period;
}

/** Beside a date the hire moved (an offer accepted after its start, 0503; the owner, 20 Nov 2026: «keep it but add a hint
 *  beside it shifted to this date because the offer is accepted at this time»): «نُقل إلى هذا التاريخ لأن العرض قُبل في
 *  10 ديسمبر», `hiredOn` being the hire's day in Riyadh. */
export const offerMovedHint = (hiredOn: string, today: string): string =>
  `نُقل إلى هذا التاريخ لأن العرض قُبل في ${quoteDayLabel(hiredOn, today)}`;

/** When a milestone ends, as its row says it: «حتى 15 ديسمبر»; for one filed before the end dates (0501), its days
 *  («7 أيام»); '' where it says neither. */
export function stageEndLabel(s: Pick<ProposedStage, "endsOn" | "durationDays">, today: string): string {
  if (stageHasEnd(s)) return `حتى ${quoteDayLabel(s.endsOn ?? "", today)}`;
  return s.durationDays > 0 ? quoteDaysLabel(s.durationDays) : "";
}
