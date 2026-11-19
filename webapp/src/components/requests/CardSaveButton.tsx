// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";
import { saveItem, savedIds, unsaveItem } from "@/lib/api/saved";

/**
 * The project card's save button, at the end of its last line: the app's `SaveRequestButton`
 * (`mobile-app/lib/ui/widgets/request/save_request_button.dart`) — a bookmark, not a heart («how a contractor keeps
 * work they intend to answer»), its tooltips and its confirmation word for word.
 *
 * ONE read for a whole board: every card on the page asks the same store, which reads the visitor's saved projects once
 * (`GET /me/saved/request`) and again only when the tab is shown again (the site's «reads again when shown»), never once
 * per card. Drawn for a signed-in visitor of the new backend's build alone, as the site's other save buttons are
 * (`SaveToggle`); a guest's, and a Firebase build's, draws nothing and costs nothing.
 */
export const SAVE_TIP = { on: "إزالة من الطلبات المحفوظة", off: "حفظ الطلب" } as const;
export const SAVED_SAID = { on: "حُفظ الطلب — تجده في «الطلبات المحفوظة»", off: "أُزيل الطلب من المحفوظة" } as const;

type Ids = ReadonlySet<string> | null;

/** The page's one copy of the visitor's saved projects: `null` until read, and for a visitor the API does not know. */
export const savedProjects = (() => {
  let ids: Ids = null;
  let inflight: Promise<void> | null = null;
  let watching = false;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const load = (): Promise<void> => {
    inflight ??= savedIds("request")
      .then((r) => {
        ids = r.ok ? new Set(r.data.ids) : null;
      })
      .catch(() => {})
      .finally(() => {
        inflight = null;
        emit();
      });
    return inflight;
  };
  const shown = () => {
    if (document.visibilityState === "visible") void load();
  };
  return {
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      if (!watching && typeof document !== "undefined") {
        watching = true;
        document.addEventListener("visibilitychange", shown);
      }
      if (ids === null) void load();
      return () => {
        listeners.delete(listener);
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
    },
  };
})();

export function CardSaveButton({ projectId }: { projectId: string }) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  if (builtSignIn !== "api" || !marked) return null;
  return <Live projectId={projectId} />;
}

function Live({ projectId }: { projectId: string }) {
  const ids = useSyncExternalStore(savedProjects.subscribe, savedProjects.snapshot, () => null);
  const reduced = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(null), 2000);
    return () => clearTimeout(t);
  }, [said]);

  // Nothing until the list is read: a bookmark drawn empty and then filled would say «not saved» about a saved one.
  if (ids === null) return null;
  const saved = ids.has(projectId);
  const tip = saved ? SAVE_TIP.on : SAVE_TIP.off;

  async function toggle() {
    if (busy) return;
    const on = !saved;
    setBusy(true);
    savedProjects.set(projectId, on);
    const r = on ? await saveItem("request", projectId) : await unsaveItem("request", projectId);
    // L2's 404: the project is gone and nothing was saved; any other refusal leaves it as it was.
    if (!r.ok) savedProjects.set(projectId, !on);
    else setSaid(on ? SAVED_SAID.on : SAVED_SAID.off);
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
        className={`grid size-8 place-items-center rounded-full transition-colors duration-fast focus-visible:outline-2 focus-visible:outline-accent ${
          saved ? "bg-accent-soft text-accent" : "text-ink-faint hover:bg-card hover:text-accent"
        }`}
      >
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
      {/* The app's SnackBar, as a website's bubble over the button; read out to a screen reader as it appears. */}
      <span role="status" aria-live="polite" className="sr-only">
        {said ?? ""}
      </span>
      <AnimatePresence>
        {said && (
          <motion.span
            aria-hidden="true"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: reduced ? 0 : 4 }}
            transition={{ duration: seconds(FAST), ease: EASE.enter }}
            className="pointer-events-none absolute bottom-full end-0 mb-2 w-max max-w-[15rem] rounded-xl bg-deep px-3 py-2 text-[12px] font-medium leading-snug text-white shadow-lg"
          >
            {said}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}
