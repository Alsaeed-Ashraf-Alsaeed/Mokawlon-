// منصة مقاولون — what the inbox asks of the sign-in the build runs (W-2y): mark one of the visitor's notifications
// read. Firebase's engine makes the inbox's own write; the new backend's asks the API. Chosen by notificationChoice.ts.
import type { NoticeStep } from "@/lib/models/noticeActions";

export interface NotificationEngine {
  /** Marks the notification read: done, or the sentence its failure is said in (the row then reverts, and the list says it). */
  markRead(id: string): Promise<NoticeStep>;
  /** «تحديد الكل كمقروء»: every one of the visitor's. `unread` is what the page holds unread, for a store that marks by
   *  id (Firebase); the new backend marks them all itself (K5). */
  markAllRead(unread: readonly string[]): Promise<NoticeStep>;
  /** A notification deleted, once its moment to undo has passed (K6, or the Firestore document). */
  remove(id: string): Promise<NoticeStep>;
}
