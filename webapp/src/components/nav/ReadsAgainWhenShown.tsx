// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * A PAGE THAT SHOWS DATA READS IT AGAIN WHEN IT IS SHOWN AGAIN — the site's half of the app's `ReadsAgainWhenShown` mixin
 * (mobile-app/lib/ui/widgets/reads_again_when_shown.dart; root AGENTS.md: «every actions should push a notification and update
 * the relevant page», the owner, 12 Nov 2026, and «update any page you navigate to it»). The app reads again when its page comes
 * back on screen and when a push is heard while it is shown; the site has no push in a page, so it reads again when the page is
 * shown again:
 *
 *  - the tab comes back into view (`visibilitychange` to visible): another tab, another app, a phone woken up;
 *  - the browser restores the page from its own back-forward cache (`pageshow` with `persisted`);
 *  - the visitor comes BACK to it inside the site (the router's back or forward): Next.js restores that page from its client
 *    cache, as it was, so the page's segment keeps the `bfcacheId` it had (the router's docs: it «stays the same for
 *    back/forward navigations» and changes on every fresh push). A fresh visit has just been read on the server and is not read
 *    twice.
 *
 * Quietly: the read is `router.refresh()`, which merges the server's new render without losing what the visitor typed, scrolled
 * or opened. At most one read per `QUIET_MS`, so a return heard twice (visibility and pageshow) costs one read. After the
 * visitor's OWN action a page reads again where the action answers (`router.refresh()` there), not here.
 *
 * Use `<ReadsAgainWhenShown />` on a server page, or `useReadsAgainWhenShown(read)` in a client component that reads through the
 * API itself. Read cost: one render of the page (its core calls) per return, none while hidden, none on a fresh visit.
 */
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";

/** Two returns closer than this are one return. */
export const QUIET_MS = 1500;

/** What of the page's document and window this listens to. */
export interface ShownTab {
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
  readonly visibilityState?: DocumentVisibilityState;
}

/**
 * Calls `read` each time the page is shown again (`doc` visible after hidden; `win`'s `pageshow` from the back-forward cache), at
 * most once per `quietMs` by `now`. Returns the stop. Pure of React, so a test drives it with two event targets.
 */
export function watchShown(
  read: () => void,
  doc: ShownTab,
  win: ShownTab,
  { quietMs = QUIET_MS, now = () => Date.now() }: { quietMs?: number; now?: () => number } = {},
): () => void {
  let last = Number.NEGATIVE_INFINITY;
  const again = () => {
    const at = now();
    if (at - last < quietMs) return;
    last = at;
    read();
  };
  const onVisibility = () => {
    if (doc.visibilityState === "visible") again();
  };
  const onPageShow = (event: Event) => {
    if ((event as PageTransitionEvent).persisted) again();
  };
  doc.addEventListener("visibilitychange", onVisibility);
  win.addEventListener("pageshow", onPageShow);
  return () => {
    doc.removeEventListener("visibilitychange", onVisibility);
    win.removeEventListener("pageshow", onPageShow);
  };
}

/** The `bfcacheId` each page path last showed in this tab: the same one again on a mount is a back or forward restore. */
const seen = new Map<string, string>();

/** Whether a page at `path` mounting with `bfcacheId` is one the router restored from its cache (true), or a fresh visit
 *  (false), and remembers it. A path with no id (a router before bfcacheId) is never taken for a restore. */
export function restoredFromCache(path: string, bfcacheId: string | undefined, memory: Map<string, string> = seen): boolean {
  if (!bfcacheId) return false;
  const before = memory.get(path);
  memory.set(path, bfcacheId);
  return before === bfcacheId;
}

/** Reads again (`read`) each time this component's page is shown again: the tab back in view, a back-forward restore, and a
 *  return inside the site. The latest `read` is called, so a closure over new props is never stale. */
export function useReadsAgainWhenShown(read: () => void): void {
  const router = useRouter();
  const path = usePathname();
  const latest = useRef(read);
  useEffect(() => {
    latest.current = read;
  });
  const bfcacheId = (router as { bfcacheId?: string }).bfcacheId;
  useEffect(() => {
    if (restoredFromCache(path, bfcacheId)) latest.current();
    return watchShown(() => latest.current(), document, window);
  }, [path, bfcacheId]);
}

/** On a server-drawn page: the page reads again, quietly, each time it is shown again. Draws nothing. */
export function ReadsAgainWhenShown() {
  const router = useRouter();
  useReadsAgainWhenShown(() => router.refresh());
  return null;
}
