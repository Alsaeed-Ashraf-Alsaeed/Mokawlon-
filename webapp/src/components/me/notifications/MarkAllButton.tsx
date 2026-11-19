// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useSyncExternalStore } from "react";
import { loadNotificationEngine } from "./notificationChoice";
import { sharedBell } from "./unreadBellShared";
import { inboxHasUnread } from "@/lib/models/unreadBell";
import { toast } from "@/components/ui/toastStore";
import { NOTICE_COPY, noticeErrorText, type NoticeStep } from "@/lib/models/noticeActions";

/** The bar «تحديد الكل كمقروء» sits in, at the end of the line above the inbox's every state. */
export const MARK_ALL_BAR = "mb-3 flex flex-wrap items-center justify-end gap-3";

/** No row drawn: the error boundary's, whose first page never came. */
const NO_ROWS: readonly { id: string; read: boolean }[] = [];

/**
 * «تحديد الكل كمقروء», the app's `_MarkAllAction` (notifications_page.dart). The app draws it in the page's bar, over the
 * inbox's every state — the rows, the empty inbox, the skeleton, a first page that failed — so the site draws this one button
 * over each of them: the list (rows or its empty inbox) and the error boundary.
 *
 * Whether it has anything to do is the cubit's `hasUnread`: the bell's count (K2, the muted types left out), or an unread row
 * the reader is shown (`shown`, the muted ones left out, as the app's list holds none). A press marks every one of the
 * visitor's (K5 on the new backend; on Firebase, which marks by id, the ids `unread` names, the muted ones with the rest),
 * draws the rows read at once (`flip`), and says what it came to as the app does: «تم تحديد الكل كمقروء», or the failure's
 * sentence with the rows put back. On Firebase no bell reads: the rows alone.
 */
export function MarkAllButton({ shown = NO_ROWS, unread = shown, flip }: {
  /** The rows the reader is shown. */
  shown?: readonly { id: string; read: boolean }[];
  /** Every row held, muted ones too: the unread among them are what a store that marks by id is told. */
  unread?: readonly { id: string; read: boolean }[];
  /** Draws these rows read (true) as the press goes out, or unread again (false) when it did not land. */
  flip?: (read: boolean, ids: readonly string[]) => void;
}) {
  const bell = useSyncExternalStore(sharedBell.subscribe, sharedBell.getSnapshot, () => null);
  const hasUnread = inboxHasUnread(bell, shown);

  async function markAll() {
    if (!hasUnread) return;
    const ids = unread.filter((n) => !n.read).map((n) => n.id);
    flip?.(true, ids);
    const failed = (): NoticeStep => ({ ok: false, message: noticeErrorText("") });
    const done = await loadNotificationEngine().then((engine) => engine.markAllRead(ids), failed);
    if (done.ok) toast(NOTICE_COPY.markedAll);
    else {
      // Put back by id the rows it drew read, and only those: an older page added meanwhile stays.
      flip?.(false, ids);
      toast(done.message, { tone: "error" });
    }
  }

  // Material's done_all before the words, the whole at 45% while there is nothing to mark. Pressed, it gives a little;
  // hovered, it takes the brand's tint, only while it can act.
  return (
    <button
      type="button"
      onClick={() => void markAll()}
      disabled={!hasUnread}
      className="inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-sm font-bold text-accent transition-[opacity,background-color,scale] duration-fast enabled:hover:bg-tint enabled:active:scale-95 disabled:opacity-45"
    >
      <svg data-glyph="done_all" viewBox="0 0 24 24" aria-hidden="true" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 12.5 6.5 17M12 11.5l5-5M7 12.5l4.5 4.5L22 6.5" />
      </svg>
      {NOTICE_COPY.markAll}
    </button>
  );
}
