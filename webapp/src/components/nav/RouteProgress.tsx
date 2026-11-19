// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useSyncExternalStore } from "react";
import { navPending, navPendingServer, subscribeNav } from "@/lib/navProgress";

/**
 * The bar across the top of the document while a navigation is resolving.
 *
 * It does not track real progress — nothing here knows how far along a server
 * render is, and a bar that claimed to would be lying. It eases toward 90% and
 * waits there, which is the honest version of the same reassurance: something
 * is happening, and it has not finished. When the page arrives it runs the
 * last stretch to the end as it fades, so it is seen to finish rather than to
 * vanish part-way.
 *
 * A brand gradient with a glowing head, growing from the right — the edge an
 * RTL reader starts from. Rendered once in the layout, above everything, so it
 * survives the page content being replaced.
 */
export function RouteProgress() {
  const pending = useSyncExternalStore(subscribeNav, navPending, navPendingServer);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px] transition-opacity duration-medium ${
        pending ? "opacity-100" : "opacity-0 delay-150"
      }`}
    >
      <div
        className={`h-full origin-right rounded-s-none rounded-e-full bg-[linear-gradient(to_left,var(--color-tint),var(--color-brand-splash)_55%,var(--color-accent))] shadow-[0_0_14px_rgba(13,133,77,0.6)] ${
          pending ? "animate-route-progress" : "scale-x-100 transition-transform duration-medium ease-[var(--ease-glide)]"
        }`}
      />
    </div>
  );
}
