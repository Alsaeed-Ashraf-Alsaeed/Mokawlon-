"use client";

import { useState } from "react";
import Link from "next/link";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import type { NotificationRow } from "@/lib/data/me";
import { Reveal } from "@/components/motion/Reveal";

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
      // `good` and `sponsoredAd` target ids are not addressable on their own —
      // a listing is keyed by seller *and* date — so those rows stay unlinked
      // rather than pointing somewhere that 404s.
      default:
        return null;
    }
  }

  return (
    <ul className="mt-6 flex flex-col gap-2">
      {rows.map((n, i) => {
        const to = href(n);
        const body = (
          <div
            className={`card p-3.5 transition-colors duration-fast ${
              n.read ? "" : "border-accent/40 bg-tint/25"
            }`}
          >
            <div className="flex items-start gap-2">
              {!n.read && (
                <span
                  aria-label="غير مقروء"
                  className="mt-1.5 size-2 shrink-0 rounded-full bg-accent"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{n.title}</p>
                {n.body && <p className="mt-0.5 text-sm text-ink-muted">{n.body}</p>}
                {n.createdAtMs && (
                  <time
                    dateTime={new Date(n.createdAtMs).toISOString()}
                    className="mt-1 block text-xs text-ink-faint"
                  >
                    {new Intl.DateTimeFormat("ar-SA", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(n.createdAtMs))}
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
