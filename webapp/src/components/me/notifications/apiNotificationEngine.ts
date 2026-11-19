// منصة مقاولون — the inbox on the new backend (W-2y): a notification marked read through K4, as the visitor, on the
// session's cookies. The server keeps it the visitor's own.
import { deleteNotification, markAllNotificationsRead, markNotificationRead } from "@/lib/api/notifications";
import { noticeFailure, type NoticeStep } from "@/lib/models/noticeActions";
import type { ApiResult } from "@/lib/api/wire";
import type { NotificationEngine } from "./notificationEngine";
import { askBellAgain } from "./unreadBellShared";

/** A step's answer; one the server took asks the bell again (the cubit's `_inbox.recount()` after K4, K5 and K6 alike). */
function stepped(r: ApiResult<unknown>): NoticeStep {
  if (!r.ok) return { ok: false, message: noticeFailure(r.status, r.error) };
  askBellAgain();
  return { ok: true };
}

export const apiNotificationEngine: NotificationEngine = {
  markRead: async (id) => stepped(await markNotificationRead(id)),
  // K5: the server marks every one of the visitor's, the pages not drawn here too, as the app's does.
  markAllRead: async () => stepped(await markAllNotificationsRead()),
  // K6.
  remove: async (id) => stepped(await deleteNotification(id)),
};
