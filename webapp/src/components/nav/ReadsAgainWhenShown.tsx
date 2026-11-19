// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
 *    twice. Each caller is told about its OWN mount (`shownAgain`), so callers on one path never answer for each other: a page's
 *    and one in the layout above it (whose id is the layout's) each hear the same back navigation, and two on one fresh visit
 *    (a page and a form it loads after it) are both a fresh visit.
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

/** Whether a page at `path` mounting with `bfcacheId` is one the router restored from its cache (true), or a fresh visit
 *  (false), and remembers it in `memory`, which is ONE caller's own: the same id again on a path is a back or forward restore.
 *  A path with no id (a router before bfcacheId) is never taken for a restore. Callers that share a path go through
 *  `shownAgain`, which keeps each caller's mount apart. */
export function restoredFromCache(path: string, bfcacheId: string | undefined, memory: Map<string, string>): boolean {
  if (!bfcacheId) return false;
  const before = memory.get(path);
  memory.set(path, bfcacheId);
  return before === bfcacheId;
}

/** A page shown in this tab, by its path and the `bfcacheId` a caller mounted with: how many callers show it now, and whether
 *  what they show is a return. */
export interface ShownPage {
  now: number;
  returned: boolean;
}

/** The pages remembered: past this many, the oldest one no caller shows now is forgotten (a return to it reads as a fresh visit). */
export const SHOWN_KEPT = 200;

/** Every caller's pages in this tab (`shownAgain`). */
const shown = new Map<string, ShownPage>();

/**
 * A caller mounting on `path` with `bfcacheId` (the id of the segment the caller is in: the page's, or the layout's above it):
 * whether this is a return — that page was shown here before and nobody shows it now, so the router brought it back by its back
 * or forward — and `gone`, which the caller calls on its unmount. A caller joining one that shows the page now is on the same
 * visit, and is told what that one was told. A caller with no id is never told of a return.
 *
 * Kept by path AND id, so no caller's id stands over another's: a layout's caller and a page's on one path each hear the same
 * back navigation. A layout's id stays while the layout does, so its caller hears every arrival at a path it was shown on: its own
 * data is not drawn again by the page's server render.
 */
export function shownAgain(
  path: string,
  bfcacheId: string | undefined,
  pages: Map<string, ShownPage> = shown,
): { returned: boolean; gone: () => void } {
  if (!bfcacheId) return { returned: false, gone: () => {} };
  const key = `${path}\n${bfcacheId}`;
  let page = pages.get(key);
  if (page === undefined) {
    page = { now: 0, returned: false };
    pages.set(key, page);
    forgetOldest(pages);
  } else if (page.now === 0) {
    page.returned = true;
  }
  page.now++;
  const mine = page;
  let left = false;
  return {
    returned: mine.returned,
    gone: () => {
      if (left) return;
      left = true;
      mine.now--;
    },
  };
}

function forgetOldest(pages: Map<string, ShownPage>): void {
  if (pages.size <= SHOWN_KEPT) return;
  for (const [key, page] of pages) {
    if (page.now === 0) {
      pages.delete(key);
      return;
    }
  }
}

/**
 * `read`, held while the browser says it is offline. Next 16.3.4 turns a `router.refresh()` whose fetch fails into a browser
 * navigation (fetch-server-response.js, its MPA fallback), and the browser then swaps the whole page for its own offline page:
 * a page kept as it was is better than that. `navigator.onLine` false is certain (no network at all); true only means maybe, so
 * only false holds the read. Asked at each read, not once: the connection comes and goes while the page stays.
 */
export function unlessOffline(
  read: () => void,
  nav: () => { onLine?: boolean } | undefined = () => (typeof navigator === "undefined" ? undefined : navigator),
): () => void {
  return () => {
    if (nav()?.onLine === false) return;
    read();
  };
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
    // This caller's own mount, by the id it mounted with: a return is heard by every caller on the page, each for itself.
    const read = unlessOffline(() => latest.current());
    const mine = shownAgain(path, bfcacheId);
    if (mine.returned) read();
    const stop = watchShown(read, document, window);
    return () => {
      stop();
      mine.gone();
    };
  }, [path, bfcacheId]);
}

/** On a server-drawn page: the page reads again, quietly, each time it is shown again. Draws nothing. */
export function ReadsAgainWhenShown() {
  const router = useRouter();
  useReadsAgainWhenShown(() => router.refresh());
  return null;
}
