// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Profile completeness, ported from
 * `mobile-app/lib/data/models/profile_completeness.dart`.
 *
 * The weights are not arbitrary — they rank the gaps by what each one actually
 * costs a contractor in lost work, which is why `topGap` is always the thing
 * worth doing next rather than the first empty field on the form.
 */
import type { UserModel } from "./user";

export interface ProfileGap {
  label: string;
  /** Why it matters, shown under the label. */
  why: string;
  weight: number;
}

export interface ProfileCompleteness {
  percent: number;
  /** Missing items, most costly first. Empty when complete. */
  gaps: ProfileGap[];
}

const hasText = (v: string) => v.trim().length > 0;

/**
 * Customers score as complete: none of this applies to them, and showing a
 * customer a "your profile is 40% complete" banner would be pestering them to
 * fill in fields that do nothing.
 */
export function completenessOf(user: UserModel): ProfileCompleteness {
  if (user.wasCustomer) return { percent: 100, gaps: [] };

  const gaps: ProfileGap[] = [];
  let score = 0;

  // 35 — the one that decides whether work can reach them at all.
  if (user.services.length > 0) score += 35;
  else
    gaps.push({
      label: "أضف تخصصاتك",
      why: "بدون تخصصات لن تصلك إشعارات المشاريع الجديدة ولن تظهر في نتائج العملاء",
      weight: 35,
    });

  // 20 — the first question a customer asks.
  if (hasText(user.hourlyRate)) score += 20;
  else
    gaps.push({
      label: "حدد سعر ساعة العمل",
      why: "العملاء يقارنون الأسعار قبل التواصل",
      weight: 20,
    });

  // 20 — what distinguishes two contractors in the same trade.
  if (hasText(user.aboutMe)) score += 20;
  else
    gaps.push({
      label: "اكتب نبذة عنك",
      why: "اشرح خبرتك ونوع الأعمال التي تنفذها",
      weight: 20,
    });

  // 15 — a card with a face gets opened more than one without.
  if (hasText(user.imageUrl)) score += 15;
  else
    gaps.push({
      label: "أضف صورة لملفك",
      why: "الملفات التي تحمل صورة تحظى بثقة أكبر",
      weight: 15,
    });

  // 10 — proof, which matters most when everything else is equal.
  if (user.projects.length > 0) score += 10;
  else
    gaps.push({
      label: "أضف أعمالًا سابقة",
      why: "صور أعمالك السابقة أقوى دليل على جودة تنفيذك",
      weight: 10,
    });

  gaps.sort((a, b) => b.weight - a.weight);
  return { percent: score, gaps };
}

/** The gap worth doing next, or null when the profile is complete. */
export const topGap = (c: ProfileCompleteness): ProfileGap | null =>
  c.gaps[0] ?? null;

/** Below this the app nudges rather than staying quiet. */
export const shouldPrompt = (c: ProfileCompleteness): boolean => c.percent < 70;
