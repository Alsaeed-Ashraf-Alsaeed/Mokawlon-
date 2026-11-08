// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState, useSyncExternalStore } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import type { NotificationView } from "@/lib/models/notification";
import { loadNotificationEngine } from "./notifications/notificationChoice";
import { Reveal } from "@/components/motion/Reveal";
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

  return (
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
              <div className="min-w-0 flex-1">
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
          <li key={n.id}>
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
          </li>
        );
      })}
    </ul>
  );
}
