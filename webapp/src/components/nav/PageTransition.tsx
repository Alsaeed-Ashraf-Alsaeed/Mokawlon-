// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import * as React from "react";
import { usePathname } from "next/navigation";

/**
 * The route change: the page left behind fades out where the browser has view
 * transitions, and the page arriving plays its entrance everywhere.
 *
 * ## The arrival
 *
 * The `key`: when the pathname changes React unmounts the old subtree and
 * mounts the new one, and a fresh element restarts the `.page-enter` keyframes
 * — a shared-axis slide along the reading direction with a fade, the app's
 * `AppPageRoute`. All of it is CSS, so it costs no client bundle beyond
 * `usePathname`, and runs for a reader whose JavaScript never arrives.
 *
 * ## The departure, where the browser can
 *
 * Doing an exit used to mean keeping the outgoing tree alive after the router
 * had replaced it — freezing a copy of the previous page, with a class of bug
 * where the screen shows content that is no longer there. A view transition
 * needs none of that: the browser keeps a *picture* of the old page. React's
 * `<ViewTransition>` (in the React canary the App Router runs) names this page
 * while it leaves, `exit="page-exit"`, and globals.css fades that picture out
 * over the arriving page and holds the header above it. Nothing else is named:
 * the arrival is still `.page-enter`, so a browser without view transitions —
 * or a React without `ViewTransition`, as in the tests — renders exactly the
 * wrapper it always did, and nothing animates twice. `router.refresh()`, a
 * search-param change and a Suspense reveal keep the pathname, so they are an
 * update, and `default="none"` leaves them still.
 *
 * `children` stays server-rendered: it is passed through as a prop, which is
 * the one arrangement that lets a client component wrap server content without
 * dragging it across the boundary.
 */
type Transition = React.ComponentType<{
  children: React.ReactNode;
  enter?: string;
  exit?: string;
  update?: string;
  share?: string;
  default?: string;
}>;

const ViewTransition = (React as unknown as { ViewTransition?: Transition }).ViewTransition;

export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const page = (
    <div key={pathname} className="page-enter">
      {children}
    </div>
  );
  if (!ViewTransition) return page;
  return (
    <ViewTransition key={pathname} exit="page-exit" enter="none" update="none" share="none" default="none">
      {page}
    </ViewTransition>
  );
}
