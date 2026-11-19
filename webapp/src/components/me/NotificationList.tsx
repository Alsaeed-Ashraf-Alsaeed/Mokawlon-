// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { NOTICE_GONE, NOTICE_OPENS, NOTICE_REPLY, noticeTone, type NotificationView } from "@/lib/models/notification";
import { loadNotificationEngine } from "./notifications/notificationChoice";
import { Reveal } from "@/components/motion/Reveal";
import { NoticeIcon, NoticeMotion } from "./notifications/NoticeIcon";
import { toast } from "@/components/ui/toastStore";
import { arabicRelativeTime } from "@/lib/models/time";
import { withDayHeaders } from "@/lib/models/noticeDays";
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
export function NotificationList({ initial, gone = null }: { initial: NotificationView[]; gone?: string | null }) {
  const [rows, setRows] = useState(initial);
  const pending = useRef<{ id: string; timer: ReturnType<typeof setTimeout>; send: () => void } | null>(null);
  // G9: the row whose tap found its item gone, said on the row as the app's toast says it.
  // A project's notice whose door found nothing comes back here with its id: said on its row, or above the list when the row
  // is not on this page.
  const [goneAt, setGoneAt] = useState<string | null>(gone);
  // The page read again (the tab came back into view: NoticesReadAgain, the app's ReadsAgainWhenShown): its rows replace these,
  // but for one whose delete is still waiting out its «تراجع».
  const [drawnFrom, setDrawnFrom] = useState(initial);
  if (drawnFrom !== initial) {
    setDrawnFrom(initial);
    setRows(initial.filter((n) => n.id !== pending.current?.id));
  }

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

  // «تحديد الكل كمقروء» and a delete with «تراجع» (notifications_page.dart). What an action came to goes out as the site's
  // toast (the layout's <Toaster />), as the app's `showDoneToast` and its refusals; the status line keeps only a project
  // door's «لم يعد هذا العنصر متاحا» for a row not on this page. The undo bar holds the one deleted row for the app's four
  // seconds, then the delete goes out — and a second delete inside them sends the first at once, as the app's next SnackBar
  // closes the one before it. (It stays the list's own: the site's toast carries no action, and this one carries «تراجع».)
  const [said, setSaid] = useState<string | null>(() => (gone !== null && !initial.some((n) => n.id === gone) ? NOTICE_GONE : null));
  const [undoing, setUndoing] = useState<{ row: NotificationView; index: number } | null>(null);
  const hasUnread = rows.some((n) => !n.read);
  const engineFailed = (): NoticeStep => ({ ok: false, message: noticeErrorText("") });

  async function markAll() {
    if (!hasUnread) return;
    const before = rows;
    const unread = rows.filter((n) => !n.read).map((n) => n.id);
    setSaid(null);
    setRows((r) => r.map((n) => (n.read ? n : { ...n, read: true })));
    const done = await loadNotificationEngine().then((engine) => engine.markAllRead(unread), engineFailed);
    if (done.ok) toast(NOTICE_COPY.markedAll);
    else {
      setRows(before);
      toast(done.message, { tone: "error" });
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
          toast(done.message, { tone: "error" });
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
    <NoticeMotion />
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
      {withDayHeaders(visible, (n) => n.createdAtMs ?? null).map((row, i) => {
        // notifications_page.dart `_buildList`: a header above each calendar day, «اليوم», «أمس», a weekday, then the date.
        // It sticks softly under the site's header while its day scrolls by.
        if (row.kind === "day")
          return (
            <li key={`day-${row.key}`} data-day-header="" className="sticky top-[calc(var(--header-h)+0.5rem)] z-10 flex justify-center pt-1 first:pt-0">
              <Reveal index={i % 6}>
                <span suppressHydrationWarning className="inline-block rounded-pill border border-line/70 bg-surface/80 px-3.5 py-1 text-xs font-bold text-ink-muted shadow-sm backdrop-blur-md">
                  {row.label}
                </span>
              </Reveal>
            </li>
          );
        const n = row.item;
        const to = n.href;
        const tone = noticeTone(n.type);
        const body = (
          <div
            className={`card relative overflow-hidden p-5 ps-6 transition-[transform,background-color] duration-medium ease-enter group-hover:-translate-y-0.5 ${
              n.read ? "bg-card/60" : ""
            }`}
            style={{ "--tone": tone } as React.CSSProperties}
          >
            {/* The type's rail at the start edge, and an unread row's soft glow in its colour: opacity alone, which fades
                when the row is read (notification_tile.dart: unread rows wear the type's border and a shadow). */}
            <span aria-hidden="true" className={`absolute inset-y-0 start-0 w-1 bg-[var(--tone)] transition-opacity duration-slow ${n.read ? "opacity-25" : "opacity-100"}`} />
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 rounded-[inherit] bg-[radial-gradient(120%_90%_at_100%_0%,color-mix(in_srgb,var(--tone)_16%,transparent),transparent_70%)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--tone)_45%,transparent)] transition-opacity duration-deliberate ease-enter ${
                n.read ? "opacity-0" : "opacity-100"
              }`}
            />
            <div className="relative flex items-start gap-3">
              {/* The type's glyph at the row's start, as the app's tile draws it (`notificationTypeIcon`), popping in just after
                  its row rises. */}
              <NoticeIcon type={n.type} read={n.read} />
              <div className="min-w-0 flex-1 pe-8">
                <p className={`line-clamp-2 transition-colors duration-medium ${n.read ? "font-medium text-ink-muted" : "font-bold"}`}>{n.title}</p>
                {n.body && <p className="mt-1 line-clamp-3 text-sm leading-relaxed text-ink-muted">{n.body}</p>}
                {goneAt === n.id && (
                  <p role="status" className="rise-in mt-2 text-sm font-medium text-amber-800">
                    {NOTICE_GONE}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  {n.createdAtMs && (
                    <time
                      dateTime={new Date(n.createdAtMs).toISOString()}
                      title={NOTIFICATION_TIME.format(new Date(n.createdAtMs))}
                      suppressHydrationWarning
                      className="block text-xs text-ink-faint"
                    >
                      {arabicRelativeTime(new Date(n.createdAtMs))}
                    </time>
                  )}
                  {/* A notice of one rating offers its answer (0458): «رد», the same place the row opens, the rating with its
                      answer box. Inside the row, not a link of its own: a link inside its link would be two. */}
                  {n.reply && to ? (
                    <span className="inline-flex items-center gap-1 rounded-pill bg-[color-mix(in_srgb,var(--tone)_14%,transparent)] px-2.5 py-0.5 text-xs font-bold text-[var(--tone)] transition-transform duration-medium ease-pop group-hover:scale-110 group-active:scale-95">
                      <svg viewBox="0 0 20 20" aria-hidden="true" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M8 5 3 10l5 5M3.5 10H12a5 5 0 0 1 5 5v1" />
                      </svg>
                      {NOTICE_REPLY}
                    </span>
                  ) : to ? (
                    <span className="text-xs font-medium text-[var(--tone)] opacity-70 transition-opacity duration-fast group-hover:opacity-100">
                      {NOTICE_OPENS}
                    </span>
                  ) : null}
                </div>
              </div>
              {/* A dot is colour, and colour alone is not a state: the text is what a screen reader reads. It shrinks away
                  when the row is read rather than vanishing in one frame. */}
              <span
                data-unread={!n.read}
                className={`mt-1.5 size-2.5 shrink-0 rounded-full bg-[var(--tone)] shadow-[0_0_0_4px_color-mix(in_srgb,var(--tone)_18%,transparent)] transition-[transform,opacity] duration-medium ease-pop ${
                  n.read ? "scale-0 opacity-0" : "scale-100 opacity-100"
                }`}
              >
                {!n.read && <span className="sr-only">غير مقروء</span>}
              </span>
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
                <Link href={to} prefetch={false} onClick={() => !n.read && markRead(n.id)} className="block group rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                  {body}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    // A row that names something which will not open says so, as the app's tap does: an item gone (G9), or a
                    // target whose page this reader cannot reach.
                    if (n.gone || n.opens) setGoneAt(n.id);
                    return n.read ? undefined : markRead(n.id);
                  }}
                  className="block group w-full rounded-2xl text-start"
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
              className="absolute end-3 top-3 grid size-8 place-items-center rounded-full text-ink-faint transition-[transform,background-color,color] duration-fast hover:rotate-90 hover:bg-black/5 hover:text-ink active:scale-90"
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
