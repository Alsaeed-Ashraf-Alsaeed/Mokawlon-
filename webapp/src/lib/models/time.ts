// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { arabicCount } from "@/lib/arabicCount";

/**
 * Relative-time labels, shared by every card.
 *
 * Arabic has a dual, so one/two/many are three grammatical forms rather than a
 * count and a noun — the same treatment `responseLabel` gives the response-time
 * badge. This began as `postedLabel` on a request; the moment ads and listings
 * wanted a posted-time too, the ladder moved here so all three climb the same
 * one.
 */
export function agoLabel(d: Date | null, now = new Date()): string | null {
  if (!d) return null;
  const days = Math.floor((now.getTime() - d.getTime()) / 86_400_000);
  if (days <= 0) return "اليوم";
  if (days === 1) return "أمس";
  if (days === 2) return "منذ يومين";
  if (days < 11) return `منذ ${days} أيام`;
  if (days < 30) return `منذ ${days} يوماً`;
  const months = Math.floor(days / 30);
  if (months === 1) return "منذ شهر";
  if (months === 2) return "منذ شهرين";
  if (months < 11) return `منذ ${months} أشهر`;
  const years = Math.floor(days / 365);
  if (years <= 1) return "منذ سنة";
  if (years === 2) return "منذ سنتين";
  return `منذ ${years} سنوات`;
}

// The app's own ladder for a moment, to the minute (mobile-app/lib/ui/widgets/notifications/arabic_relative_time.dart): the
// time on a chat's card. Its four counted forms each, [one, two, 3–10, 11 and more], word for word; chatCard.test.ts holds
// them to the Dart.
const MINUTE_FORMS = ["دقيقة", "دقيقتين", "دقائق", "دقيقة"] as const;
const HOUR_FORMS = ["ساعة", "ساعتين", "ساعات", "ساعة"] as const;
const DAY_FORMS = ["يوم", "يومين", "أيام", "يومًا"] as const;
const MONTH_FORMS = ["شهر", "شهرين", "أشهر", "شهرًا"] as const;
const YEAR_FORMS = ["سنة", "سنتين", "سنوات", "سنة"] as const;

/** The app's `arabicCounted`: one and two are words of their own, 3–10 the plural after the number, 11 and more the
 *  singular after it; past a hundred the last two digits decide, and 100, 101, 102 take the singular without its
 *  tanween («100 عرض»). Said by the site's one count rule, `arabicCount`, in this list's order. */
export function arabicCounted(count: number, forms: readonly [string, string, string, string]): string {
  return arabicCount(count, { one: forms[0], two: forms[1], few: forms[2], many: forms[3] });
}

/**
 * The app's `arabicRelativeTime`: «الآن», «منذ 5 دقائق», «منذ ساعتين», …, «منذ سنة». A moment ahead of `now` (two clocks
 * that disagree) reads as now, never as a negative age. Whole minutes, hours and days, as Dart's Duration counts them; a
 * month is thirty days and a year 365, as the app's are.
 */
export function arabicRelativeTime(moment: Date, now = new Date()): string {
  const ms = Math.max(0, now.getTime() - moment.getTime());
  const minutes = Math.floor(ms / 60_000);
  const hours = Math.floor(ms / 3_600_000);
  const days = Math.floor(ms / 86_400_000);
  if (minutes < 1) return "الآن";
  if (minutes < 60) return `منذ ${arabicCounted(minutes, MINUTE_FORMS)}`;
  if (hours < 24) return `منذ ${arabicCounted(hours, HOUR_FORMS)}`;
  if (days < 30) return `منذ ${arabicCounted(days, DAY_FORMS)}`;
  if (days < 365) return `منذ ${arabicCounted(Math.floor(days / 30), MONTH_FORMS)}`;
  return `منذ ${arabicCounted(Math.floor(days / 365), YEAR_FORMS)}`;
}

/** The ladder's forms, for the test that holds them to the app's. */
export const RELATIVE_TIME_FORMS = {
  minute: MINUTE_FORMS, hour: HOUR_FORMS, day: DAY_FORMS, month: MONTH_FORMS, year: YEAR_FORMS,
} as const;
