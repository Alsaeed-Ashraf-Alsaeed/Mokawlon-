// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
 * is happening, and it has not finished.
 *
 * Rendered once in the layout, above everything, so it survives the page
 * content being replaced.
 */
export function RouteProgress() {
  const pending = useSyncExternalStore(subscribeNav, navPending, navPendingServer);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 transition-opacity duration-fast ${
        pending ? "opacity-100" : "opacity-0"
      }`}
    >
      <div
        className={`h-full origin-right bg-accent ${pending ? "animate-route-progress" : ""}`}
      />
    </div>
  );
}
