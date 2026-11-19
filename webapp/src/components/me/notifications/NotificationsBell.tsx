// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

// THE BELL: the site half of notifications_bell.dart. The app draws it at the top of «حسابي» (profile_page.dart) and its count
// on the «الإشعارات» tab (home_page.dart `NotificationsUnreadBadge`), for a signed-in account only; the site draws it in the
// header (the site's navigation, where the app's tab bar is) and on «حسابي». A tap opens the inbox. The count is K2's, told the
// types muted in this browser, read once per page shown for every bell on it, again when the page is shown again and after the
// visitor's own mark (unreadBellShared.ts); nothing for a guest, and nothing on a build for Firebase, which has no K2.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AppLink } from "@/components/nav/AppLink";
import { watchShown } from "@/components/nav/ReadsAgainWhenShown";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { DELIBERATE, EASE, FAST, SLOW, SPRING, seconds } from "@/lib/motion";
import { prefsServerSnapshot, prefsSnapshot, subscribePrefs } from "@/lib/prefs";
import {
  NO_UNREAD, bellBadgeText, bellLabel, bellMotion, countStep, type UnreadBadge, type UnreadBellStore,
} from "@/lib/models/unreadBell";
import { sharedBell } from "./unreadBellShared";

/** Where the bell opens: the inbox (`openNotificationsPage`). */
export const INBOX_HREF = "/me/notifications";

/** The two places' looks: on the header's bar, as the menu's button; on «حسابي», a white disc. */
export type BellLook = "bar" | "panel";

/** What a bell does as the sign-in and the page move: a page shown to a signed-in visitor reads (once, for every bell on it), and
 *  a sign-in ended draws none. A guest reads nothing. */
export function bellFollows(store: Pick<UnreadBellStore, "pageShown" | "clear">, signedIn: boolean, path: string): void {
  if (signedIn) store.pageShown(path);
  else store.clear();
}

export function NotificationsBell({ look = "bar", store = sharedBell }: { look?: BellLook; store?: UnreadBellStore }) {
  const pathname = usePathname();
  // A gate that listens, as the site's others do: a refresh refused in place tells it (subscribeToMark).
  const signedIn = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  const badge = useSyncExternalStore(store.subscribe, store.getSnapshot, () => null);
  // This browser's switches (/me/settings): the count is asked again when the muted types moved, as the cubit's `_tellMuted`.
  const prefs = useSyncExternalStore(subscribePrefs, prefsSnapshot, prefsServerSnapshot);
  const signedInNow = useRef(signedIn);
  signedInNow.current = signedIn;

  useEffect(() => {
    if (builtSignIn !== "api") return;
    bellFollows(store, signedIn, pathname);
  }, [signedIn, pathname, store]);

  useEffect(() => {
    if (builtSignIn === "api" && signedIn && prefs > 0) store.mutedMoved();
  }, [prefs, signedIn, store]);

  // Shown again (the tab back in view, a back-forward restore): asked again, one read however many bells heard it.
  useEffect(() => {
    if (builtSignIn !== "api") return;
    return watchShown(() => {
      if (signedInNow.current) store.returned();
    }, document, window);
  }, [store]);

  if (builtSignIn !== "api" || !signedIn) return null;
  return <NotificationsBellView badge={badge ?? NO_UNREAD} look={look} />;
}

const LOOK: Record<BellLook, string> = {
  bar: "size-11 text-ink hover:bg-accent-soft hover:text-accent",
  panel:
    "size-12 bg-surface text-accent shadow-[0_8px_22px_-14px_rgba(16,40,27,0.55)] ring-1 ring-line/70 hover:bg-accent-soft",
};

/**
 * The figure the badge shows while its count moves: from the last count to the new one, counted up (easeOutCubic over SLOW), and
 * `beat`, bumped at each change, which replays the badge's pop and, when the count went up, the bell's ring. Under reduced motion
 * the new figure at once and no beat (bellMotion).
 */
function useBellBeat(count: number, reduced: boolean): { figure: number; beat: number; ring: boolean } {
  const last = useRef(count);
  const [figure, setFigure] = useState(count);
  const [beat, setBeat] = useState({ n: 0, ring: false });
  useEffect(() => {
    const from = last.current;
    last.current = count;
    if (from === count) return;
    const move = bellMotion(reduced, from, count);
    if (move.pop) setBeat((b) => ({ n: b.n + 1, ring: move.ring }));
    if (!move.countUp) {
      setFigure(count);
      return;
    }
    let raf = 0;
    let start: number | null = null;
    const step = (t: number) => {
      start ??= t;
      const p = (t - start) / SLOW;
      setFigure(countStep(from, count, p));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [count, reduced]);
  return { figure: reduced ? count : figure, beat: beat.n, ring: beat.ring };
}

/** The bell, drawn: the inbox's link, named for a screen reader as the app's Semantics, and the red count while anything is unread. */
export function NotificationsBellView({ badge, look = "bar" }: { badge: UnreadBadge; look?: BellLook }) {
  const reduced = useReducedMotion() === true;
  const unread = badge.count > 0;
  const { figure, beat, ring } = useBellBeat(badge.count, reduced);
  // While the figure counts, plain numbers; «20+» once it has arrived at a capped count.
  const text = bellBadgeText({ count: figure, capped: badge.capped && figure === badge.count });
  return (
    <AppLink
      href={INBOX_HREF}
      // No prefetch: the bell is on every page, and a prefetch of the inbox would read its shell for each one.
      prefetch={false}
      spinner={false}
      aria-label={bellLabel(badge)}
      data-bell={look}
      className={`focus-ring relative grid shrink-0 place-items-center rounded-full transition-colors duration-fast ${LOOK[look]}`}
    >
      {/* Keyed by the beat, so each change mounts a new span: `initial={false}` would start it at its last keyframe and the bell
          would never ring (seen in a browser, N9). From upright, the ring plays once per beat that asks for it. */}
      <motion.span
        key={`ring-${beat}`}
        aria-hidden="true"
        className="grid origin-top place-items-center"
        initial={{ rotate: 0 }}
        animate={ring && beat > 0 ? { rotate: [0, -16, 13, -8, 4, 0] } : { rotate: 0 }}
        transition={{ duration: seconds(DELIBERATE), ease: EASE.enter }}
      >
        <BellGlyph active={unread} />
      </motion.span>
      <AnimatePresence initial={false}>
        {unread && (
          <motion.span
            key="badge"
            aria-hidden="true"
            data-bell-count={text}
            dir="ltr"
            className="absolute -end-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10.5px] font-bold leading-none text-white tabular-nums ring-2 ring-surface"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.4 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.4 }}
            transition={reduced ? { duration: seconds(FAST) } : SPRING.soft}
          >
            <motion.span
              key={`pop-${beat}`}
              className="block"
              initial={reduced || beat === 0 ? false : { scale: 1.35 }}
              animate={{ scale: 1 }}
              transition={SPRING.soft}
            >
              {text}
            </motion.span>
          </motion.span>
        )}
      </AnimatePresence>
    </AppLink>
  );
}

/** Material's two bells as strokes, the site's line weight: `notifications_none`, and `notifications_active` with its two arcs. */
function BellGlyph({ active }: { active: boolean }) {
  return (
    <svg
      data-glyph={active ? "notifications_active" : "notifications_none"}
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6.5 10a5.5 5.5 0 0 1 11 0c0 4 1.5 5.5 1.5 5.5H5s1.5-1.5 1.5-5.5z" />
      <path d="M10.2 19a2 2 0 0 0 3.6 0" />
      {active && (
        <>
          <path d="M3.4 9.6a8.6 8.6 0 0 1 2.3-5.1" />
          <path d="M20.6 9.6a8.6 8.6 0 0 0-2.3-5.1" />
        </>
      )}
    </svg>
  );
}
