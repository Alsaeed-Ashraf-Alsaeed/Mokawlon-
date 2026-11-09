// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import type { NotificationView } from "@/lib/models/notification";
import { loadNotificationEngine } from "./notifications/notificationChoice";
import { Reveal } from "@/components/motion/Reveal";
import { NOTICE_COPY, UNDO_MS, noticeErrorText, type NoticeStep } from "@/lib/models/noticeActions";
import {
  allowsType,
  prefsServerSnapshot,
  prefsSnapshot,
  readMuted,
  subscribePrefs,
} from "@/lib/prefs";

/**
 * Pinned to Riyadh, never to the runtime's own zone.
 *
 * This list is server-rendered from `myNotifications` and then hydrated, and the
 * two runtimes do not share a clock: Vercel runs UTC, a Saudi visitor's browser
 * runs Asia/Riyadh. Without the zone the same notification is stamped three
 * hours apart either side of hydration, which React reports as a mismatch and a
 * reader reports as the wrong time.
 */
const NOTIFICATION_TIME = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Riyadh",
});

/**
 * The inbox.
 *
 * Marking read is the build's engine's (W-2y, `notifications/notificationChoice.ts`):
 * on Firebase a client write the rules keep the owner's, on the new backend K4,
 * which the server keeps the visitor's own — so this component never has to. Where
 * each row points was decided by the page, from the database it read.
 *
 * The optimistic flip is safe in the direction it goes: if the write fails the
 * row reverts, and the worst case is a notification that looks read for a
 * moment. Going the other way — waiting for the server before dimming the row —
 * makes every tap feel broken on a slow connection.
 */
export function NotificationList({ initial }: { initial: NotificationView[] }) {
  const [rows, setRows] = useState(initial);
  // G9: the row whose tap found its item gone, said on the row as the app's toast says it.
  const [goneAt, setGoneAt] = useState<string | null>(null);

  // The channel switches on /me/settings were previously inert: they wrote to
  // localStorage and nothing read it back, so muting a channel changed the
  // toggle and nothing else. The inbox now filters by the same `channelFor`
  // mapping the app uses. Version 0 on the server and during hydration, so the
  // unfiltered list matches the server markup and narrows once the preference
  // can actually be read.
  const version = useSyncExternalStore(
    subscribePrefs,
    prefsSnapshot,
    prefsServerSnapshot,
  );
  const muted = version > 0 ? readMuted() : new Set<never>();
  const visible = rows.filter((n) => allowsType(n.type, muted));

  async function markRead(id: string) {
    const before = rows;
    setRows((r) => r.map((n) => (n.id === id ? { ...n, read: true } : n)));
    const landed = await loadNotificationEngine().then((engine) => engine.markRead(id), () => false);
    if (!landed) setRows(before);
  }

  // «تحديد الكل كمقروء» and a delete with «تراجع» (notifications_page.dart). The status line says what the last
  // action came to; the undo bar holds the one deleted row for the app's four seconds, then the delete goes out — and
  // a second delete inside them sends the first at once, as the app's next SnackBar closes the one before it.
  const [said, setSaid] = useState<string | null>(null);
  const [undoing, setUndoing] = useState<{ row: NotificationView; index: number } | null>(null);
  const pending = useRef<{ id: string; timer: ReturnType<typeof setTimeout>; send: () => void } | null>(null);
  const hasUnread = rows.some((n) => !n.read);
  const engineFailed = (): NoticeStep => ({ ok: false, message: noticeErrorText("") });

  async function markAll() {
    if (!hasUnread) return;
    const before = rows;
    const unread = rows.filter((n) => !n.read).map((n) => n.id);
    setSaid(null);
    setRows((r) => r.map((n) => (n.read ? n : { ...n, read: true })));
    const done = await loadNotificationEngine().then((engine) => engine.markAllRead(unread), engineFailed);
    if (done.ok) setSaid(NOTICE_COPY.markedAll);
    else {
      setRows(before);
      setSaid(done.message);
    }
  }

  function putBack(row: NotificationView, index: number) {
    setRows((r) => {
      if (r.some((x) => x.id === row.id)) return r;
      const next = [...r];
      next.splice(Math.min(index, next.length), 0, row);
      return next;
    });
  }

  function dismiss(row: NotificationView) {
    if (pending.current) {
      clearTimeout(pending.current.timer);
      pending.current.send();
    }
    const index = rows.findIndex((x) => x.id === row.id);
    if (index === -1) return;
    setSaid(null);
    setRows((r) => r.filter((x) => x.id !== row.id));
    setUndoing({ row, index });
    // Not cleared when the page goes: a delete the reader let stand still lands after they have moved on, as the
    // app's cubit outlives its page. Only «تراجع» stops it.
    const send = () => {
      if (pending.current?.id === row.id) pending.current = null;
      setUndoing((u) => (u?.row.id === row.id ? null : u));
      void loadNotificationEngine().then((engine) => engine.remove(row.id), engineFailed).then((done) => {
        if (!done.ok) {
          putBack(row, index);
          setSaid(done.message);
        }
      });
    };
    pending.current = { id: row.id, timer: setTimeout(send, UNDO_MS), send };
  }

  function undo() {
    if (!undoing) return;
    if (pending.current?.id === undoing.row.id) {
      clearTimeout(pending.current.timer);
      pending.current = null;
    }
    putBack(undoing.row, undoing.index);
    setUndoing(null);
  }

  return (
    <>
    <div className="mb-3 flex flex-wrap items-center justify-end gap-3">
      {said && (
        <p role="status" className="me-auto text-sm text-ink-muted">
          {said}
        </p>
      )}
      <button
        type="button"
        onClick={() => void markAll()}
        disabled={!hasUnread}
        className="rounded-pill px-3 py-1.5 text-sm font-bold text-accent transition-opacity duration-fast hover:bg-tint disabled:opacity-45"
      >
        {NOTICE_COPY.markAll}
      </button>
    </div>
    <ul className="flex flex-col gap-3">
      {visible.length === 0 && rows.length > 0 && (
        <li className="rounded-2xl border border-dashed border-line py-12 text-center text-ink-faint">
          كل الإشعارات مخفية بإعدادات القنوات الحالية.
        </li>
      )}
      {visible.map((n, i) => {
        const to = n.href;
        const body = (
          <div
            className={`card p-5 transition-colors duration-fast ${
              n.read ? "" : "border-accent/40 bg-tint/25"
            }`}
          >
            <div className="flex items-start gap-3">
              {!n.read && (
                // A dot is colour, and colour alone is not a state. The text
                // is what a screen reader reads and what survives a
                // high-contrast or monochrome rendering.
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent">
                  <span className="sr-only">غير مقروء</span>
                </span>
              )}
              <div className="min-w-0 flex-1 pe-8">
                <p className="font-bold">{n.title}</p>
                {n.body && <p className="mt-1 text-sm leading-relaxed text-ink-muted">{n.body}</p>}
                {goneAt === n.id && (
                  <p role="status" className="mt-2 text-sm font-medium text-amber-800">
                    لم يعد هذا العنصر متاحا
                  </p>
                )}
                {n.createdAtMs && (
                  <time
                    dateTime={new Date(n.createdAtMs).toISOString()}
                    className="mt-2 block text-xs text-ink-faint"
                  >
                    {NOTIFICATION_TIME.format(new Date(n.createdAtMs))}
                  </time>
                )}
              </div>
            </div>
          </div>
        );

        return (
          <li key={n.id} className="relative">
            <Reveal index={i % 6}>
              {to ? (
                // Not prefetched: an inbox draws up to fifty links and a reader opens one. On the new backend each
                // points at an id its page redirects to the slug, two to four requests a link while the inbox is
                // open (W-2n's lesson: keep a link whose target may redirect out of the prefetch).
                <Link href={to} prefetch={false} onClick={() => !n.read && markRead(n.id)} className="block">
                  {body}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (n.gone) setGoneAt(n.id);
                    return n.read ? undefined : markRead(n.id);
                  }}
                  className="block w-full text-start"
                >
                  {body}
                </button>
              )}
            </Reveal>
            {/* Beside the row, not inside it: a button inside its link would open the notification too. */}
            <button
              type="button"
              onClick={() => dismiss(n)}
              aria-label={NOTICE_COPY.remove}
              title={NOTICE_COPY.remove}
              className="absolute end-3 top-3 grid size-8 place-items-center rounded-full text-ink-faint transition-colors duration-fast hover:bg-black/5 hover:text-ink"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M5 5l10 10M15 5L5 15" />
              </svg>
            </button>
          </li>
        );
      })}
    </ul>
    {/* Over the centre's seal (SbcSeal: z-40, bottom-left, on every page), as every dialog is: under it, «تراجع» could
        not be pressed on a phone's width — the walk's own finding. */}
    {undoing && (
      <div
        role="status"
        className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-4 rounded-xl bg-ink px-4 py-3 text-sm text-white shadow-xl"
      >
        <span>{NOTICE_COPY.deleted}</span>
        <button type="button" onClick={undo} className="font-bold text-amber-200 hover:text-white">
          {NOTICE_COPY.undo}
        </button>
      </div>
    )}
    </>
  );
}
