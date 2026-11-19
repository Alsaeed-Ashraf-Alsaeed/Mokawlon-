// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
import type { AskedServiceModel } from "./askedService";
import { scopeOf, specOf } from "./askedService";
import { answerMissing } from "./projectBrief";
import { fieldsFor } from "@/lib/generated/projectSchema";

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

/* -------------------------------------------------- the request's side */

/**
 * How ready a request is to be priced.
 *
 * The sibling of `completenessOf` above, pointed the other way: that one
 * measures whether work can reach a contractor, this one whether a contractor
 * can answer with a number instead of «السعر بعد المعاينة».
 *
 * KEEP IN SYNC with `RequestCompleteness` in
 * `mobile-app/lib/data/models/request_completeness.dart`. The weights are
 * pinned against the Dart by tests on both sides, because a request that reads
 * «مفصّل» on the phone and «مختصر» in the browser is two products disagreeing
 * about one document.
 *
 * **Derived, never stored.** Every screen that shows it already holds the whole
 * document, so it costs nothing; a stored field would cost a rules bound, a
 * backfill, and a number that disagrees with the answers it summarises the
 * first time one is written without the other.
 */
export type RequestReadiness = "thin" | "detailed" | "quotable";

export const READINESS_LABEL: Record<RequestReadiness, string> = {
  thin: "مختصر",
  detailed: "مفصّل",
  quotable: "جاهز للتسعير",
};

export const READINESS_HINT: Record<RequestReadiness, string> = {
  thin: "يحتاج تفاصيل أكثر قبل أن يستطيع المقاول تسعيره",
  detailed: "فيه ما يكفي لتقدير مبدئي",
  quotable: "فيه ما يكفي لعرض سعر دقيق",
};

export interface RequestGap {
  label: string;
  why: string;
  weight: number;
}

export interface RequestCompleteness {
  percent: number;
  gaps: RequestGap[];
  readiness: RequestReadiness;
  topGap: RequestGap | null;
}

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/**
 * Whether the project says where it is — the app's `AskedService.hasSiteLocation` (00a0fd7f, the owner, 10 Nov 2026:
 * «google map link remove it»): a pin, both coordinates, or a usable maps link. The form asks for the pin alone now, so
 * a project placed on the map and given no link still earns the location's ten points. One coordinate is not a place.
 * The link is already gated to known maps hosts on the way in, so a non-empty one is a usable one.
 */
export const hasSiteLocation = (r: Pick<AskedServiceModel, "lat" | "lng" | "locationUrl">): boolean =>
  (r.lat != null && r.lng != null) || r.locationUrl !== "";

export function requestCompleteness(r: AskedServiceModel): RequestCompleteness {
  const gaps: RequestGap[] = [];
  let score = 0;

  // 45 — the catalogue's questions, scored by how many were answered rather
  // than as a yes/no, because a half-answered brief is half a brief.
  const BRIEF = 45;
  const spec = specOf(r);
  if (!spec) {
    gaps.push({
      label: "نوع المشروع وتفاصيله",
      why: "بدونها يقرأ المقاول فقرة ويتصل ليسأل عن كل شيء",
      weight: BRIEF,
    });
  } else {
    const fields = fieldsFor(spec, scopeOf(r));
    const answered = fields.filter((f) => !answerMissing(r.specs[f.key])).length;
    const earned =
      fields.length === 0 ? BRIEF : Math.floor((BRIEF * answered) / fields.length);
    score += earned;
    if (earned < BRIEF) {
      gaps.push({
        label: "بقية أسئلة المشروع",
        why: `أجبت عن ${answered} من ${fields.length} — الباقي هو ما يبني السعر`,
        weight: BRIEF - earned,
      });
    }
  }

  // 18 — the one thing a paragraph cannot say.
  if (r.images.length > 0) score += 18;
  else
    gaps.push({
      label: "صور الموقع",
      why: "صورة واحدة توفّر زيارة معاينة، وتغني عن «السعر بعد المعاينة»",
      weight: 18,
    });

  // 12 — a range, not a number. Declining to state one is reasonable.
  if (r.budgetMin > 0 || r.budgetMax > 0) score += 12;
  else
    gaps.push({
      label: "الميزانية التقريبية",
      why: "نطاق تقريبي يمنع العروض التي لا تناسبك أصلاً",
      weight: 12,
    });

  // 10 — distance is half of pricing: a pin or a link (`hasSiteLocation`).
  if (hasSiteLocation(r)) score += 10;
  else
    gaps.push({
      label: "موقع المشروع على الخرائط",
      why: "المسافة نصف التسعير، وبدونها يسأل عنها كل مقاول على حدة",
      weight: 10,
    });

  // 8 — an uncategorised request reaches nobody.
  if (r.services.length > 0) score += 8;
  else
    gaps.push({
      label: "التخصصات المطلوبة",
      why: "بدونها لا يصل الطلب إلى أي مقاول",
      weight: 8,
    });

  // 7 — the words around the numbers.
  if (words(r.serviceDetails) >= 15) score += 7;
  else
    gaps.push({
      label: "وصف أوضح",
      why: "سطران يشرحان ما لا تلتقطه الخانات",
      weight: 7,
    });

  gaps.sort((a, b) => b.weight - a.weight);
  const percent = Math.min(score, 100);
  return {
    percent,
    gaps,
    readiness: percent >= 75 ? "quotable" : percent >= 40 ? "detailed" : "thin",
    topGap: gaps[0] ?? null,
  };
}
