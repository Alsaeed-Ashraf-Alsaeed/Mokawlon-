// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { NOTICE_GONE, NOTICE_OPENS, NOTICE_READ, NOTICE_REPLY, NOTICE_UNREAD, noticeTone, type NotificationView } from "@/lib/models/notification";
import { loadNotificationEngine } from "./notifications/notificationChoice";
import { Reveal } from "@/components/motion/Reveal";
import { NoticeIcon, NoticeMotion } from "./notifications/NoticeIcon";
import { NoticesEnd } from "./notifications/NoticesEnd";
import { InboxMessage } from "./notifications/InboxMessage";
import { askOlder, type MoreNotices } from "./notifications/olderNotices";
import { sharedBell } from "./notifications/unreadBellShared";
import { inboxHasUnread } from "@/lib/models/unreadBell";
import { toast } from "@/components/ui/toastStore";
import { arabicRelativeTime } from "@/lib/models/time";
import { withDayHeaders } from "@/lib/models/noticeDays";
import { appendOlder, withMarks } from "@/lib/models/noticePages";
import { NOTICE_COPY, UNDO_MS, noticeErrorText, type NoticeStep } from "@/lib/models/noticeActions";
import {
  allowsType,
  prefsServerSnapshot,
  prefsSnapshot,
  readMuted,
  subscribePrefs,
} from "@/lib/prefs";

/** No row added by an older page yet. */
const NONE_ARRIVED: ReadonlyMap<string, number> = new Map();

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
 *
 * Older notices come as the app's do (`onScroll` → NotificationsCubit.loadMore): `next` is K1's cursor after the page drawn,
 * and as the list's end comes near, `more` (the page's own read, a Server Function) brings the page after it, added under
 * the rest — one page at a time, none past the last, and after a failure none until «إعادة المحاولة».
 */
export function NotificationList({ initial, gone = null, next = null, more }: {
  initial: NotificationView[];
  gone?: string | null;
  next?: string | null;
  more?: MoreNotices;
}) {
  const [rows, setRows] = useState(initial);
  // The row whose delete is still waiting out its «تراجع» (its toast still showing), which a page read again must not bring back.
  const pending = useRef<{ id: string } | null>(null);
  // G9: the row whose tap found its item gone, said on the row as the app's toast says it.
  // A project's notice whose door found nothing comes back here with its id: said on its row, or above the list when the row
  // is not on this page.
  const [goneAt, setGoneAt] = useState<string | null>(gone);
  // The older pages: the cursor after the last row drawn (null after the last page), whether one is out, and the code of the
  // last one's failure, which holds the next ask until «إعادة المحاولة» (the app's `pageFailed`).
  const [older, setOlder] = useState<{ cursor: string | null; busy: boolean; failed: string | null }>({ cursor: next, busy: false, failed: null });
  // Each added row's place in the page that brought it, so a page rises in the list's stagger from its own first row.
  const [arrived, setArrived] = useState<ReadonlyMap<string, number>>(NONE_ARRIVED);
  // One page out at a time, whatever has been drawn since it went (the app's `_loadingMore`).
  const out = useRef(false);
  // The ids marked read here whose mark has not failed (the app's `_markedRead`, a8e0c971): drawn read in every page the list
  // takes after, the page read again or an older one, which a read served before the server took the mark answers unread.
  const marked = useRef<Set<string>>(new Set());
  // The read the rows are drawn from: a page asked of an earlier one is not added to a fresh one (the app's `_firstReads`).
  const drawn = useRef(initial);
  // The page read again (shown again: nav/ReadsAgainWhenShown, the app's ReadsAgainWhenShown): its rows replace these,
  // but for one whose delete is still waiting out its «تراجع», and the older pages start again from its cursor, as the app's
  // refresh reads the first page and pages on from there.
  const [drawnFrom, setDrawnFrom] = useState(initial);
  if (drawnFrom !== initial) {
    setDrawnFrom(initial);
    setRows(withMarks(initial.filter((n) => n.id !== pending.current?.id), marked.current));
    setOlder((o) => ({ cursor: next, busy: o.busy, failed: null }));
    setArrived(NONE_ARRIVED);
  }
  drawn.current = initial;

  /** The page after the last row drawn, added under them; `again` is «إعادة المحاولة», the one ask a failure lets through. */
  async function loadOlder(again = false) {
    const cursor = older.cursor;
    if (!more || cursor === null || out.current || (older.failed !== null && !again)) return;
    out.current = true;
    const from = drawn.current;
    setOlder((o) => ({ ...o, busy: true, failed: null }));
    const page = await askOlder(more, cursor);
    out.current = false;
    if (drawn.current !== from) {
      // Read again meanwhile: its own cursor stands, and the watch asks from there.
      setOlder((o) => ({ ...o, busy: false }));
      return;
    }
    if ("failed" in page) {
      setOlder({ cursor, busy: false, failed: page.failed });
      return;
    }
    setRows((r) => appendOlder(r, withMarks(page.rows, marked.current)));
    setArrived((m) => new Map([...m, ...page.rows.map((n, i) => [n.id, i] as const)]));
    setOlder({ cursor: page.next, busy: false, failed: null });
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
  // Older pages still to come: the list's end is watched while there is a next page, or one is out (the app's footer).
  const ending = more !== undefined && (older.cursor !== null || older.busy);
  // The app's empty inbox (notifications_page.dart: `notifications.isEmpty` draws `_NotificationsMessage(icon:
  // Icons.notifications_off_outlined, message: 'لا توجد إشعارات')`): no row left to draw, each one of a channel muted here or
  // deleted, and no older page to come. The app's cubit drops a muted row before its page draws (`_visible`), so a page of them
  // is that empty inbox, never a sentence of its own; while an older page may still bring a row, the watch asks for it first.
  const empty = visible.length === 0 && !ending;

  // An engine that would not load: the app's default sentence.
  const engineFailed = (): NoticeStep => ({ ok: false, message: noticeErrorText("") });

  /** A row's tap (the cubit's `markAsRead`): drawn read at once and kept read; a mark that fails lets the id go, draws that row
   *  unread again by its id, whatever was drawn meanwhile, and says why, as the app's page says the cubit's failure. */
  async function markRead(id: string) {
    marked.current.add(id);
    setRows((r) => r.map((n) => (n.id === id ? { ...n, read: true } : n)));
    const done = await loadNotificationEngine().then((engine) => engine.markRead(id), engineFailed);
    if (done.ok) return;
    marked.current.delete(id);
    setRows((r) => r.map((n) => (n.id === id ? { ...n, read: false } : n)));
    toast(done.message, { tone: "error" });
  }

  // «تحديد الكل كمقروء» and a delete with «تراجع» (notifications_page.dart). What an action came to goes out as the site's
  // toast (the layout's <Toaster />), as the app's `showDoneToast`, its SnackBar and its refusals; the status line keeps only a
  // project door's «لم يعد هذا العنصر متاحا» for a row not on this page.
  const [said, setSaid] = useState<string | null>(() => (gone !== null && !initial.some((n) => n.id === gone) ? NOTICE_GONE : null));
  // Whether «تحديد الكل كمقروء» has anything to do (the cubit's `hasUnread`): the bell's count, or an unread row the reader is
  // shown. The count is K2's with the muted types left out (`_tellMuted`; the header's bell reads it for this page, no read of
  // its own here), so it covers an unread row on a page not drawn yet; the app's list holds no muted row (`_visible`), so a
  // muted row never wakes it. A press marks the muted ones read with the rest. On Firebase no bell reads: the rows alone.
  const bell = useSyncExternalStore(sharedBell.subscribe, sharedBell.getSnapshot, () => null);
  const hasUnread = inboxHasUnread(bell, visible);

  async function markAll() {
    if (!hasUnread) return;
    const unread = rows.filter((n) => !n.read).map((n) => n.id);
    setSaid(null);
    setRows((r) => r.map((n) => (n.read ? n : { ...n, read: true })));
    const done = await loadNotificationEngine().then((engine) => engine.markAllRead(unread), engineFailed);
    if (done.ok) toast(NOTICE_COPY.markedAll);
    else {
      // Put back by id the rows it drew read, and only those: an older page added meanwhile stays.
      const flipped = new Set(unread);
      setRows((r) => r.map((n) => (flipped.has(n.id) ? { ...n, read: false } : n)));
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

  /**
   * A delete is the app's SnackBar (`onDismissed`): the row leaves at once, and the site's toast says «تم حذف الإشعار» with
   * «تراجع» for the app's four seconds — held still while the pointer is on it or focus is in it. «تراجع» puts the row back and
   * sends nothing; the toast leaving any other way sends the delete: its time ran out, it was closed, or a second delete's toast
   * took its place, which sends the first at once, as the app's next SnackBar clears the one before it. A delete that does not
   * land puts its row back where it was and says why.
   */
  function dismiss(row: NotificationView) {
    const index = rows.findIndex((x) => x.id === row.id);
    if (index === -1) return;
    setSaid(null);
    setRows((r) => r.filter((x) => x.id !== row.id));
    const settled = () => {
      if (pending.current?.id === row.id) pending.current = null;
    };
    // Not stopped when the page goes: a delete the reader let stand still lands after they have moved on, as the app's cubit
    // outlives its page (the toast is the layout's). Only «تراجع» stops it.
    const send = () => {
      settled();
      void loadNotificationEngine().then((engine) => engine.remove(row.id), engineFailed).then((done) => {
        if (!done.ok) {
          putBack(row, index);
          toast(done.message, { tone: "error" });
        }
      });
    };
    pending.current = { id: row.id };
    toast(NOTICE_COPY.deleted, {
      tone: "info",
      duration: UNDO_MS,
      action: {
        label: NOTICE_COPY.undo,
        onAction: () => {
          settled();
          putBack(row, index);
        },
      },
      onClose: (why) => {
        if (why !== "action") send();
      },
    });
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
      {/* The app's action (notifications_page.dart `_MarkAllAction`): Material's done_all before the words, the whole at 45%
          while there is nothing to mark. Pressed, it gives a little; hovered, it takes the brand's tint, only while it can act. */}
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
    </div>
    {empty ? (
      <InboxMessage glyph="notifications_off_outlined" message={NOTICE_COPY.empty} />
    ) : (
    <ul className="flex flex-col gap-3" aria-busy={older.busy || undefined}>
      {withDayHeaders(visible, (n) => n.createdAtMs ?? null).map((row, i, drawnRows) => {
        // Where the row rises in the stagger: its place on the page drawn, or in the page that brought it; a day's header
        // with the row under it.
        const under = row.kind === "day" ? drawnRows[i + 1] : row;
        const rise = ((under?.kind === "item" ? arrived.get(under.item.id) : undefined) ?? i) % 6;
        // notifications_page.dart `_buildList`: a header above each calendar day, «اليوم», «أمس», a weekday, then the date.
        // It sticks softly under the site's header while its day scrolls by.
        if (row.kind === "day")
          return (
            <li key={`day-${row.key}`} data-day-header="" className="sticky top-[calc(var(--header-h)+0.5rem)] z-10 flex justify-center pt-1 first:pt-0">
              <Reveal index={rise}>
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
            className={`card relative overflow-hidden p-5 ps-6 transition-[translate,background-color] duration-medium ease-enter group-hover:-translate-y-0.5 ${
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
                {/* The tile's Semantics: a screen reader hears the row's state first, as the app's says it. */}
                <span className="sr-only">{n.read ? NOTICE_READ : NOTICE_UNREAD}</span>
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
                      className="inline-flex items-center gap-1 text-xs text-ink-faint"
                    >
                      {/* Material's schedule clock, as the app's tile draws it before the time. */}
                      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="9" />
                        <path d="M12 7v5l3 2" />
                      </svg>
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
              {/* The tile's sixteen-pixel place at the row's end (notification_tile.dart): the unread dot, or, while the
                  row's page is on its way (the tile's `busy`), a spinner where the dot was. It sits at the row's foot, on its
                  time line: the × that deletes the row holds the top of the same edge, and drawn under it the dot was hidden. */}
              <span className="relative mb-1 grid size-4 shrink-0 place-items-center self-end">
                {/* A dot is colour, and colour alone is not a state: the text is what a screen reader reads. It shrinks
                    away when the row is read rather than vanishing in one frame: Tailwind writes `scale`, not `transform`,
                    so the transition names it. */}
                <span
                  data-unread={!n.read}
                  className={`size-2.5 rounded-full bg-[var(--tone)] shadow-[0_0_0_4px_color-mix(in_srgb,var(--tone)_18%,transparent)] transition-[scale,opacity] duration-medium ease-pop group-has-[[data-pending]]:scale-0 group-has-[[data-pending]]:opacity-0 ${
                    n.read ? "scale-0 opacity-0" : "scale-100 opacity-100"
                  }`}
                >
                </span>
                {/* The link's pending state (AppLink's beacon) shows it; none drawn, so none spinning, on any other row. */}
                <span
                  aria-hidden="true"
                  data-opening=""
                  className="absolute hidden size-3.5 animate-spin rounded-full border-2 border-[var(--tone)] border-t-transparent group-has-[[data-pending]]:block"
                />
              </span>
            </div>
          </div>
        );

        return (
          <li key={n.id} className="relative">
            <Reveal index={rise}>
              {to ? (
                // Not prefetched: an inbox draws twenty links a page and a reader opens one. On the new backend each
                // points at an id its page redirects to the slug, two to four requests a link while the inbox is
                // open (W-2n's lesson: keep a link whose target may redirect out of the prefetch).
                // Its pending state is drawn inside the row, in the dot's place, as the app's tile draws its `busy`: the
                // link's own spinner (`spinner`) would land under the card and push the rows below it down.
                <Link href={to} prefetch={false} spinner={false} onClick={() => !n.read && markRead(n.id)} className="block group rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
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
              className="absolute end-3 top-3 grid size-8 place-items-center rounded-full text-ink-faint transition-[rotate,scale,background-color,color] duration-fast hover:rotate-90 hover:bg-black/5 hover:text-ink active:scale-90"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M5 5l10 10M15 5L5 15" />
              </svg>
            </button>
          </li>
        );
      })}
    </ul>
    )}
    {ending && (
      <NoticesEnd
        armed={older.cursor !== null && !older.busy && older.failed === null}
        busy={older.busy}
        failed={older.failed}
        onNear={() => void loadOlder()}
        onRetry={() => void loadOlder(true)}
      />
    )}
    </>
  );
}
