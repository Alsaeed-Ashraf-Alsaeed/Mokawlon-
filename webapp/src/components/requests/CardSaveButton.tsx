// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useContext, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";
import { watchShown } from "@/components/nav/ReadsAgainWhenShown";
import { saveItem, savedIds, unsaveItem } from "@/lib/api/saved";
import { toast, type ToastOptions } from "@/components/ui/toastStore";
import { OwnCardContext, type OwnCardState } from "./ownCard";
import { browserStorage } from "@/lib/browserStorage";
import { GUEST_SAVED_KEY, handGuestSavedOnce, readGuestSaved, toggledGuest, writeGuestSaved } from "@/lib/guestSaved";
import { SAVE_TIP, SAVED_SAID, SAVED_SAID_MS } from "@/lib/models/savedWords";

/*
 * The project card's save button, at the end of its last line: the app's `SaveRequestButton`
 * (`mobile-app/lib/ui/widgets/request/save_request_button.dart`) — a bookmark, not a heart («how a contractor keeps
 * work they intend to answer»), its tooltips and its confirmation word for word.
 *
 * ONE read for a whole board: every card on the page asks the same store, which reads the visitor's saved projects once
 * (`GET /me/saved/request`) and again only when the tab is shown again (the site's «reads again when shown»), never once
 * per card, and forgets it with the page's last bookmark (a new page reads its own). A guest's is the app's too («Works for guests»): kept in this browser (`guestProjects`), read from it with no
 * request at all, and taken by the account the guest signs in as, once (`handGuestSavedOnce`, before the board's one
 * read). Drawn on the new backend's build alone, as the site's other save buttons are
 * (`SaveToggle`); a guest's, and a Firebase build's, draws nothing and costs nothing.
 */

/** The words, the app's, one definition (`@/lib/models/savedWords`), re-exported for the tests and for whoever imported them here. */
export { SAVE_TIP, SAVED_SAID, SAVED_SAID_MS };

/** The app's SnackBar after a toggle the server took (or a guest's, kept in this browser), as the site's toast: one
 *  place on the page for every confirmation, read out to a screen reader by the Toaster's live region. */
export function sayToggled(on: boolean, say: (message: string, options?: ToastOptions) => unknown = toast): void {
  say(on ? SAVED_SAID.on : SAVED_SAID.off, { tone: on ? "success" : "info", duration: SAVED_SAID_MS });
}

type Ids = ReadonlySet<string> | null;

/** The page's one copy of the visitor's saved projects: `null` until read, and for a visitor the API does not know. */
export const savedProjects = (() => {
  let ids: Ids = null;
  let inflight: Promise<void> | null = null;
  let unwatch: (() => void) | null = null;
  // Moves each time the copy is forgotten: an answer to a read begun before that is dropped, not drawn for the next page.
  let epoch = 0;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const load = (): Promise<void> => {
    const mine = epoch;
    // A guest who has just signed in: their saved projects join the account's first, once, so the one read holds them.
    inflight ??= handGuestSavedOnce()
      .catch(() => 0)
      .then(() => savedIds("request"))
      .then((r) => {
        if (mine !== epoch) return;
        ids = r.ok ? new Set(r.data.ids) : null;
      })
      .catch(() => {})
      .finally(() => {
        if (mine !== epoch) return;
        inflight = null;
        emit();
      });
    return inflight;
  };
  return {
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      // Read again whenever the page is shown again — back on the tab, or restored from the back-forward cache — by
      // the same watch as the page's own read (D's ReadsAgainWhenShown): one read per return, however many cards.
      if (!unwatch && typeof document !== "undefined" && typeof window !== "undefined") {
        unwatch = watchShown(() => void load(), document, window);
      }
      if (ids === null) void load();
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        // The page's last bookmark is gone: the copy goes with it, as the contractors' does (`signedInContractors`). The next page, or the
        // next account signed in on this browser, reads its own list once on mount and never filters by this one's (the round 17 review's
        // B1: «الطلبات المحفوظة» dropped a project bookmarked elsewhere because it trusted a copy read on the board).
        unwatch?.();
        unwatch = null;
        ids = null;
        inflight = null;
        epoch += 1;
      };
    },
    snapshot: (): Ids => ids,
    /** The visitor's own toggle, kept in the copy at once so every card of the same project agrees. */
    set(id: string, on: boolean) {
      const next = new Set(ids ?? []);
      if (on) next.add(id);
      else next.delete(id);
      ids = next;
      emit();
    },
    /** Tests only: forget the copy. */
    reset() {
      ids = null;
      inflight = null;
      epoch += 1;
      unwatch?.();
      unwatch = null;
    },
  };
})();

/**
 * A guest's saved projects, in this browser (`@/lib/guestSaved`): read from storage when the first card asks, never
 * from the network; another tab's save is heard through the browser's `storage` event. `null` on the server and until
 * read, so a bookmark is never drawn empty and then filled.
 */
export const guestProjects = (() => {
  let ids: Ids = null;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const heard = (e: StorageEvent) => {
    if (e.key !== GUEST_SAVED_KEY) return;
    ids = new Set(readGuestSaved());
    emit();
  };
  return {
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      if (ids === null && typeof window !== "undefined") {
        ids = new Set(readGuestSaved());
        window.addEventListener("storage", heard);
        queueMicrotask(emit);
      }
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: (): Ids => ids,
    set(id: string, on: boolean) {
      const next = toggledGuest([...(ids ?? readGuestSaved())], id, on);
      writeGuestSaved(next, browserStorage());
      ids = new Set(next);
      emit();
    },
    /** Tests only: forget the copy. */
    reset() {
      ids = null;
    },
  };
})();

/** A signed-in visitor's toggle, sent to L2/L3: true when the server took it. */
async function sendSaved(projectId: string, on: boolean): Promise<boolean> {
  const r = on ? await saveItem("request", projectId) : await unsaveItem("request", projectId);
  // L2's 404: the project is gone and nothing was saved; any other refusal leaves it as it was.
  return r.ok;
}

export function CardSaveButton({ projectId }: { projectId: string }) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  // None on one's own project, where the board knows it is (`OwnCardContext`): the app's `viewerOwnsRequest`. While the board is
  // still asking (`"waiting"`: the app's pages hold such a control the same way, `OwnHold`) the bookmark is not DRAWN yet, but the
  // visitor's saved list is already being read: `Live` is mounted, and it is `Live` that starts that read, so it runs beside the
  // board's own read and not after it (the Opus review of batch P, S1).
  const own = useContext(OwnCardContext);
  if (builtSignIn !== "api" || own === true) return null;
  return marked ? <Live projectId={projectId} store={savedProjects} send={sendSaved} own={own} /> : <Live projectId={projectId} store={guestProjects} send={null} own={own} />;
}

type ProjectStore = { subscribe: (l: () => void) => () => void; snapshot: () => Ids; set: (id: string, on: boolean) => void };

function Live({ projectId, store, send, own }: { projectId: string; store: ProjectStore; send: typeof sendSaved | null; own: OwnCardState }) {
  const ids = useSyncExternalStore(store.subscribe, store.snapshot, () => null);
  const reduced = useReducedMotion();
  const [busy, setBusy] = useState(false);

  // Nothing until the list is read: a bookmark drawn empty and then filled would say «not saved» about a saved one. Nothing either
  // while the board is still asking whose the card is (`own` is then `"waiting"`): the read above is already out.
  if (ids === null || own !== false) return null;
  const saved = ids.has(projectId);
  const tip = saved ? SAVE_TIP.on : SAVE_TIP.off;

  async function toggle() {
    if (busy) return;
    const on = !saved;
    setBusy(true);
    store.set(projectId, on);
    // A guest's is this browser's alone: nothing to send.
    const taken = send ? await send(projectId, on) : true;
    if (!taken) store.set(projectId, !on);
    else sayToggled(on);
    setBusy(false);
  }

  return (
    <div data-save="" className="absolute bottom-[17px] end-5 z-30 sm:bottom-[21px] sm:end-6">
      <motion.button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-pressed={saved}
        aria-label={tip}
        title={tip}
        whileTap={reduced ? undefined : { scale: 0.86 }}
        className={`relative grid size-8 place-items-center rounded-full transition-colors duration-fast focus-visible:outline-2 focus-visible:outline-accent ${
          saved ? "bg-accent-soft text-accent" : "text-ink-faint hover:bg-card hover:text-accent"
        }`}
      >
        {/* Saved now: a ring bursts out of the bookmark as it fills (transform and opacity; none under reduced motion,
            and none for a project already saved when the board was drawn). */}
        <AnimatePresence initial={false}>
          {saved && !reduced && (
            <motion.span
              key="burst"
              aria-hidden="true"
              data-burst=""
              initial={{ scale: 0.55, opacity: 0.75 }}
              animate={{ scale: 1.7, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: seconds(MEDIUM + FAST), ease: EASE.enter }}
              className="pointer-events-none absolute inset-0 rounded-full border-2 border-accent"
            />
          )}
        </AnimatePresence>
        <motion.svg
          key={saved ? "on" : "off"}
          initial={reduced ? false : { scale: 0.6, opacity: 0.4 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: seconds(MEDIUM), ease: EASE.pop }}
          aria-hidden="true"
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill={saved ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.2-6.5 4.2v-16a1 1 0 0 1 1-1z" />
        </motion.svg>
      </motion.button>
    </div>
  );
}
