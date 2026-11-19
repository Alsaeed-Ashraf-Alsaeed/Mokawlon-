// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The inbox's two actions the app has and the site lacked (the parity sweep of 9 Nov): «تحديد الكل كمقروء» and a
 * notification deleted with a moment to undo it, in the app's words (notifications_page.dart). A failure is said as
 * the app's page says it (`arabicNotificationsError`, through the cubit's `_describeError`).
 */
import type { ApiError } from "@/lib/api/wire";

export const NOTICE_COPY = {
  markAll: "تحديد الكل كمقروء",
  markedAll: "تم تحديد الكل كمقروء",
  deleted: "تم حذف الإشعار",
  undo: "تراجع",
  remove: "حذف الإشعار",
  /** Under a page that did not come, beside its failure (`_ListFooter`), and in the empty and error states. */
  retry: "إعادة المحاولة",
  /** Nothing received: the first page's empty state (`_NotificationsMessage`, `pageError == null`). */
  empty: "لا توجد إشعارات",
} as const;

/**
 * The code the first page's failure is worded by. The read is the site's own server's, and what failed there never reaches
 * the browser (Next hands the boundary a digest), so it is the app's word for a failure it has no name for:
 * `arabicNotificationsError`'s default, «حدث خطأ، حاول مرة أخرى» — the API's 500 as the cubit's `_describeError` passes it on.
 */
export const FIRST_PAGE_FAILED = "internal";

/** The app's SnackBar holds its «تراجع» for four seconds before the delete goes out. */
export const UNDO_MS = 4000;

/** What an action answers: done, or the sentence to say. */
export type NoticeStep = { ok: true } | { ok: false; message: string };

/** `arabicNotificationsError`, word for word. */
export function noticeErrorText(code: string): string {
  switch (code) {
    case "unavailable":
    case "deadline-exceeded":
    case "network-request-failed":
      return "تعذر الاتصال بالإنترنت، حاول مرة أخرى";
    case "permission-denied":
    case "unauthenticated":
      return "لا تملك صلاحية عرض الإشعارات";
    case "resource-exhausted":
      return "الخدمة مشغولة حاليا، حاول بعد قليل";
    default:
      return "حدث خطأ، حاول مرة أخرى";
  }
}

/** The cubit's `_describeError` for an API refusal: nothing answered, signed out, slowed down, not served. */
export function noticeFailure(status: number, error: Pick<ApiError, "code">): string {
  if (status === 0 || error.code === "network") return noticeErrorText("unavailable");
  if (status === 401) return noticeErrorText("unauthenticated");
  if (status === 429) return noticeErrorText("resource-exhausted");
  if (status === 403) return noticeErrorText("permission-denied");
  return noticeErrorText(error.code);
}
