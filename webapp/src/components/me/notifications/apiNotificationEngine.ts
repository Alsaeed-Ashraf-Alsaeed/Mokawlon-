// منصة مقاولون — the inbox on the new backend (W-2y): a notification marked read through K4, as the visitor, on the
// session's cookies. The server keeps it the visitor's own.
import { markNotificationRead } from "@/lib/api/notifications";
import type { NotificationEngine } from "./notificationEngine";

export const apiNotificationEngine: NotificationEngine = {
  async markRead(id) {
    return (await markNotificationRead(id)).ok;
  },
};
