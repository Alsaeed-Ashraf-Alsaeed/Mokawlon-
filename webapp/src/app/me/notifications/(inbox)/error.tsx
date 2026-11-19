// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect } from "react";
import { InboxMessage } from "@/components/me/notifications/InboxMessage";
import { FIRST_PAGE_FAILED, noticeErrorText } from "@/lib/models/noticeActions";

/**
 * A first page that did not come (notifications_page.dart: NotificationsErrorState is `_NotificationsMessage(icon:
 * Icons.wifi_off_rounded, message: arabicNotificationsError(state.error), onRetry: onRefresh)`), inside the inbox's shell, which
 * the group's layout draws above this boundary. Its sentence is the app's for a failure it has no name for (FIRST_PAGE_FAILED:
 * the browser is told no more than a digest). «إعادة المحاولة» is the app's `onRefresh`, the first page read again: `retry`
 * asks the router to read the page again and clears the boundary (Next 16's; `reset` alone would draw again from the payload that failed).
 */
export default function InboxError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    // The digest is what ties this screen to the server's log line; the message itself stays on the server.
    console.error("inbox: the first page failed", error.digest ?? error.message);
  }, [error]);
  return <InboxMessage glyph="wifi_off_rounded" message={noticeErrorText(FIRST_PAGE_FAILED)} onRetry={retry} />;
}
