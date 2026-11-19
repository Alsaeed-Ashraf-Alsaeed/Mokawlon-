// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

// The site's one unread count (the app's one NotificationsCubit), shared by every bell drawn and told by the inbox's own marks.
// A module of its own, so the inbox's engine asks the bell again without bringing the bell's drawing with it.
import { UnreadBellStore, mutedTypes } from "@/lib/models/unreadBell";
import { readUnreadBadge } from "@/lib/api/notifications";
import { readMuted } from "@/lib/prefs";

/** Every bell's count: K2, told the types muted in this browser at each ask. */
export const sharedBell = new UnreadBellStore({ read: (muted) => readUnreadBadge(muted) }, () => mutedTypes(readMuted()));

/** The visitor's own mark, «تحديد الكل كمقروء» or delete, taken by the server: the bell asked again (the cubit's recount after each). */
export const askBellAgain = (): void => sharedBell.afterOwnMark();
