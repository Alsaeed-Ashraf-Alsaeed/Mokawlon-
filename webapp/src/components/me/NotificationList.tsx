// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState, useSyncExternalStore } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import type { NotificationRow } from "@/lib/data/me";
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
 * Marking read is a client write because the rules say
 * `allow update, delete: if isOwner(phone)` — the database checks ownership, so
 * this component never has to.
 *
 * The optimistic flip is safe in the direction it goes: if the write fails the
 * row reverts, and the worst case is a notification that looks read for a
 * moment. Going the other way — waiting for the server before dimming the row —
 * makes every tap feel broken on a slow connection.
 */
export function NotificationList({
  phone,
  initial,
}: {
  phone: string;
  initial: NotificationRow[];
}) {
  const [rows, setRows] = useState(initial);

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
    try {
      await updateDoc(doc(db, "users", phone, "notifications", id), { read: true });
    } catch {
      setRows(before);
    }
  }

  function href(n: NotificationRow): string | null {
    if (!n.targetId) return null;
    switch (n.targetType) {
      case "worker":
        return `/contractor/${encodeURIComponent(n.targetId)}`;
      case "request":
        return `/requests/${encodeURIComponent(n.targetId)}`;
      // A property IS addressable on its own — top-level collection, the id
      // is the whole path.
      case "property":
        return `/properties/${encodeURIComponent(n.targetId)}`;
      // So is a marketplace listing, since the rebuild moved them to a
      // top-level `listings` collection. Rows of this type were unlinked
      // because the switch predated it.
      case "listing":
        return `/marketplace/${encodeURIComponent(n.targetId)}`;
      // `good` is the pre-rebuild target, whose id is the composed
      // `{ownerPhone}/{date}` of a document under the seller's account. It
      // becomes the legacy slug the migration kept on every listing, and
      // `proxy.ts` 308s that to the canonical URL — so no lookup is needed
      // here, and the id that was not addressable now is.
      case "good": {
        const cut = n.targetId.lastIndexOf("/");
        if (cut <= 0 || cut === n.targetId.length - 1) return null;
        const slug = `${n.targetId.slice(0, cut)}__${n.targetId.slice(cut + 1)}`;
        return `/marketplace/${encodeURIComponent(slug)}`;
      }
      // A `sponsoredAd` id IS addressable, but there is no public page for one
      // on the site, so those rows stay unlinked rather than 404ing.
      default:
        return null;
    }
  }

  return (
    <ul className="flex flex-col gap-3">
      {visible.length === 0 && rows.length > 0 && (
        <li className="rounded-2xl border border-dashed border-line py-12 text-center text-ink-faint">
          كل الإشعارات مخفية بإعدادات القنوات الحالية.
        </li>
      )}
      {visible.map((n, i) => {
        const to = href(n);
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
                <Link href={to} onClick={() => !n.read && markRead(n.id)} className="block">
                  {body}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => !n.read && markRead(n.id)}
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
