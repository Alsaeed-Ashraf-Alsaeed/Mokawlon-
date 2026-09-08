// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A user's report of another user's content, and the block list.
 *
 * These are the two App Store Guideline 1.2 obligations — a way to flag
 * objectionable content, and a way to stop hearing from someone. The app has
 * carried both since it shipped; the site carried neither until now, while
 * serving exactly the same user-generated content to the open web.
 *
 * Wire values are the Dart enum names, so they must not be renamed without a
 * migration — existing report documents would stop mapping back. Ported from
 * `mobile-app/lib/data/models/content_report_model.dart`.
 */

export type ReportReason =
  | "spam"
  | "offensive"
  | "scam"
  | "prohibitedGoods"
  | "impersonation"
  | "other";

export type ReportedContentKind =
  | "profile"
  | "good"
  | "askedService"
  | "chatMessage"
  | "comment"
  | "offer"
  | "ideaPhoto"
  | "review"
  | "property"
  | "sponsoredAd";

/** The Arabic labels the app's report sheet shows, in its order. */
export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: "spam", label: "محتوى مكرر أو إعلان مزعج" },
  { value: "offensive", label: "محتوى مسيء أو غير لائق" },
  { value: "scam", label: "محاولة نصب أو احتيال" },
  { value: "prohibitedGoods", label: "سلعة أو خدمة ممنوعة" },
  { value: "impersonation", label: "انتحال شخصية أو حساب مزيف" },
  { value: "other", label: "سبب آخر" },
];

/** `firestore.rules`: `isString('details', 500)`. */
export const MAX_REPORT_DETAILS = 500;
/** `isString('contentSummary', 1000)`. */
export const MAX_REPORT_SUMMARY = 1000;
/** `isString('contentId', 200)`. */
export const MAX_REPORT_CONTENT_ID = 200;
