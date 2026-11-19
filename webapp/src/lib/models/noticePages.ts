// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The inbox's older pages, as the app loads them (mobile-app/lib/ui/pages/notifications_page.dart `onScroll`, which asks
// NotificationsCubit.loadMore within two hundred pixels of the list's end, and `_ListFooter` under the last page): the next
// page by K1's own cursor, added under the rows already drawn, one page at a time, none past the end, and after a failure none
// until «إعادة المحاولة». The site had a link to the next page instead, a word the app does not have.
import type { NotificationView } from "./notification";

/**
 * What one more page of the inbox came to: its rows and the cursor after them (null after the last), or the code of its
 * failure, which the footer words as the app's does (`arabicNotificationsError`: noticeErrorText).
 */
export type NoticePage = { rows: NotificationView[]; next: string | null } | { failed: string };

/** How near the list's end the next page is asked: the app's `position.maxScrollExtent - 200`. */
export const NEAR_END_PX = 200;

/**
 * How many notices each page of the inbox reads, the first and every older one: the app's `NotificationsInbox.pageSize`, which
 * its NotificationsApi sends as K1's `limit` for both (mobile-app/lib/data/api/notifications_inbox.dart). Core asks one past it
 * to know whether another page follows.
 */
export const NOTICE_PAGE_SIZE = 20;

/**
 * The cubit's `_withMarks` (a8e0c971): each row marked read here, whose mark has not failed, drawn read whatever a page says
 * of it — a page read while the mark was out can be served before the server took it, and nothing makes a notice unread
 * again on the server.
 */
export function withMarks<T extends { id: string; read: boolean }>(rows: T[], marked: ReadonlySet<string>): T[] {
  if (marked.size === 0) return rows;
  return rows.map((n) => (!n.read && marked.has(n.id) ? { ...n, read: true } : n));
}

/**
 * The next page added under the rows drawn (NotificationsCubit `_mergeAll`), in K1's order: newest first, so its rows go
 * below. A row already drawn keeps its place and what the reader did to it; K1 pages by id, so none should come twice, and a
 * list must not draw one twice.
 */
export function appendOlder(rows: readonly NotificationView[], page: readonly NotificationView[]): NotificationView[] {
  const drawn = new Set(rows.map((n) => n.id));
  const out = [...rows];
  for (const n of page) {
    if (drawn.has(n.id)) continue;
    drawn.add(n.id);
    out.push(n);
  }
  return out;
}
