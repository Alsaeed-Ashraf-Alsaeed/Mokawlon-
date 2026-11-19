// منصة مقاولون — the inbox on the new backend (W-2y): a notification marked read through K4, as the visitor, on the
// session's cookies. The server keeps it the visitor's own.
import { deleteNotification, markAllNotificationsRead, markNotificationRead } from "@/lib/api/notifications";
import { noticeFailure } from "@/lib/models/noticeActions";
import type { NotificationEngine } from "./notificationEngine";

export const apiNotificationEngine: NotificationEngine = {
  async markRead(id) {
    const r = await markNotificationRead(id);
    return r.ok ? { ok: true } : { ok: false, message: noticeFailure(r.status, r.error) };
  },
  // K5: the server marks every one of the visitor's, the pages not drawn here too, as the app's does.
  async markAllRead() {
    const r = await markAllNotificationsRead();
    return r.ok ? { ok: true } : { ok: false, message: noticeFailure(r.status, r.error) };
  },
  // K6.
  async remove(id) {
    const r = await deleteNotification(id);
    return r.ok ? { ok: true } : { ok: false, message: noticeFailure(r.status, r.error) };
  },
};
