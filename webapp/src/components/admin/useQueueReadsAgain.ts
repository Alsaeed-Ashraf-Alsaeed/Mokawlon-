// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * A MODERATION QUEUE ON SCREEN READS ITS LIST AGAIN, quietly, when its page is shown again (the owner's «every push FCM
 * notification should refresh its relevant page», 12 Nov 2026; the app's fixB, 915391f3f, pathwalk item 5).
 *
 * The server now writes every moderator a notice of its own when an item is sent back to «قيد المراجعة» after a decision
 * («مشروع/عقار/عرض/إعلان أُعيد إرساله للمراجعة», `projectQueue`/`propertyQueue`/`listingQueue`/`adQueue`/`verificationQueue`, 0507),
 * and the app's open queue reads its page again on that push, so the item appears without a pull. The site has no push inside
 * a page (no service worker, no notice stream: its one stream is a chat room's), so its moment is the one it has for every page
 * that shows data: the tab back in view, the browser's back-forward restore, a return inside the site
 * (`useReadsAgainWhenShown`). A moderator who left the queue open and came back to it finds the item sent back, and the list's
 * count (the shell's «يعرض هذا الجدول …» line, or on the properties queue its own «يظهر N من T، ضيّق البحث», each drawn from the
 * same server read), under the tab or view they were on.
 *
 * `held` is the queue's own: a decision in flight, or a read already under way. A read taken before the decision landed would
 * draw the decided row again (rev11's QB-b), so a return that comes while the queue is held reads nothing; the decision's own
 * `readAgain` reads once it is answered.
 */
import { useReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";

export function useQueueReadsAgain(held: boolean, readAgain: () => void): void {
  useReadsAgainWhenShown(() => {
    if (!held) readAgain();
  });
}
