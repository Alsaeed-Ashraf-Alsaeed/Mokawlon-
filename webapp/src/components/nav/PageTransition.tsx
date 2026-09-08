// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { usePathname } from "next/navigation";

/**
 * Replays the page-entrance animation on every route change.
 *
 * The whole mechanism is the `key`: when the pathname changes React unmounts
 * the old subtree and mounts the new one, and a fresh element restarts the
 * `.page-enter` keyframes. Everything visual lives in `globals.css`, so the
 * animation costs no client bundle beyond `usePathname` and still runs for a
 * reader whose JavaScript never arrives.
 *
 * `children` stays server-rendered: it is passed through as a prop, which is
 * the one arrangement that lets a client component wrap server content without
 * dragging it across the boundary.
 *
 * Deliberately NOT an exit animation. Doing that needs the outgoing tree kept
 * alive after the router has replaced it, which in the App Router means
 * freezing a copy of the previous page — the trade the `Reveal` note already
 * refused once: more machinery, a bigger bundle, and a class of bug where the
 * screen shows content that is no longer there. The progress bar and the
 * tapped element's own pending state carry the "something is happening" half;
 * this carries the arrival.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="page-enter">
      {children}
    </div>
  );
}
