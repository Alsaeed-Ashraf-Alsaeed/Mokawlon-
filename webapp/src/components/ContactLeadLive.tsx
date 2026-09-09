// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Tells a contractor — or a seller — that somebody opened a contact channel to
 * them, from the website.
 *
 * ## Why this exists as a wrapper
 *
 * The call and WhatsApp buttons are plain `<a href="tel:…">` links inside a
 * server-rendered page, and that is deliberate: they are the one thing a
 * browser does better than the app, and they work for a visitor who has never
 * installed it. Turning them into client components to attach a handler would
 * pull the Firebase SDK into a page most visitors read signed out.
 *
 * So the links are untouched and the announcement listens above them. A click
 * on either bubbles here, the lead is filed, and the navigation is not delayed
 * by a Firestore write — `notify` is never awaited and never throws.
 *
 * ## Once per visit
 *
 * Tapping call and then WhatsApp is one lead, not two, and a contractor pinged
 * twice for one customer stops reading the notification. Scoped to this mount
 * exactly as `_announcedContact` in `each_worker_page.dart` is scoped to the
 * page instance: coming back tomorrow genuinely is a new approach, so it is not
 * persisted.
 */
import { useRef, type ReactNode } from "react";
import { doc, getDoc } from "firebase/firestore";

import { db } from "@/lib/firebase/client";
import { contractorContacted } from "@/lib/notifications/events";
import { notify } from "@/lib/notifications/send";

/** Only a contractor's profile today.
 *
 *  The catalogue's other lead event, `goodInterest`, is deliberately absent:
 *  it names a `users/{owner}/goods` document, and this site has no page for
 *  one — `/me/goods` is the marketplace's `listings`, under an old URL. A
 *  seller contacted through a *listing* is told nothing on either front end;
 *  the app's `listing_page.dart` does not announce that lead either, so adding
 *  it here alone would be new drift rather than parity. */
export type ContactLeadTarget = { kind: "worker"; ownerPhone: string };

export function ContactLeadLive({
  viewer,
  target,
  className,
  children,
}: {
  /** The signed-in visitor, from the uid cookie. */
  viewer: string;
  target: ContactLeadTarget;
  className?: string;
  children: ReactNode;
}) {
  const announced = useRef(false);

  async function announce() {
    if (announced.current) return;
    if (!viewer || viewer === target.ownerPhone) return;
    announced.current = true;

    // One document read, on a real lead only, for the name the notification
    // says out loud: «فلان فتح تواصلًا معك» is a lead, «أحد المستخدمين» is a
    // shrug. The catalogue falls back to the latter if this fails.
    let viewerName = "";
    try {
      const me = await getDoc(doc(db, "users", viewer));
      viewerName = String(me.get("name") ?? me.get("userName") ?? "");
    } catch {
      // Left blank on purpose — see above.
    }

    void notify(
      target.ownerPhone,
      contractorContacted({
        customerName: viewerName,
        customerPhone: viewer,
        workerPhone: target.ownerPhone,
      }),
    );
  }

  return (
    // `onClickCapture` rather than `onClick`: a `tel:` link can take the tab
    // away before a bubbled handler runs, and the capture phase is guaranteed
    // to see the event first. Not a button and not focusable — this adds no
    // interactive element of its own, it only listens to the ones inside it.
    <div className={className} onClickCapture={() => void announce()}>
      {children}
    </div>
  );
}
