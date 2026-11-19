// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The toasts on screen, as a small store any component can push to — the same
 * wire shape as `navProgress`: a module-level list, listeners, and a snapshot
 * that changes identity only when the list does, which is what
 * `useSyncExternalStore` needs. `<Toaster />` in the root layout draws it.
 *
 * A toast confirms an action the visitor took («تم الحفظ») or says why it did
 * not happen; it never carries the only copy of something they need, because it
 * leaves on its own. It may offer one action, such as «تراجع» after a delete:
 * offered while it shows and never after, the last toast pushed out by newer
 * ones, held still while the pointer is on it or focus is in it, and `onClose`
 * says how it left, so a delete goes out only when its undo was not pressed.
 */
export type ToastTone = "success" | "error" | "info";

/** One thing the visitor can do from the toast, such as «تراجع»: a label and what pressing it does. */
export interface ToastAction {
  label: string;
  onAction: () => void;
}

/** Why a toast left: its action was pressed, its time ran out, it was closed, or a newer toast took its place. */
export type ToastCloseReason = "action" | "timeout" | "dismissed" | "replaced";

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  /** How long it stays, in ms; 0 keeps it until dismissed. */
  duration: number;
  action?: ToastAction;
}

export interface ToastOptions {
  tone?: ToastTone;
  duration?: number;
  /** Offered for as long as the toast shows, and only then: pressing it closes the toast. */
  action?: ToastAction;
  /** Told once, however the toast leaves; "action" only when its action ran. */
  onClose?: (reason: ToastCloseReason) => void;
}

/** A refusal is read more slowly than a confirmation, so it stays longer. */
export const TOAST_DURATION: Record<ToastTone, number> = { success: 3200, info: 3600, error: 5600 };

/** A toast let go after a hover or a focus never leaves sooner than this: the pointer leaving is not «gone». */
export const TOAST_RESUME_MIN = 1200;

type Schedule = (run: () => void, ms: number) => () => void;

export function createToastStore({ max = 3, schedule, now = () => Date.now() }: { max?: number; schedule: Schedule; now?: () => number }) {
  let items: ToastItem[] = [];
  let seq = 0;
  const listeners = new Set<() => void>();
  const timers = new Map<number, { cancel: () => void; due: number }>();
  const left = new Map<number, number>();
  const holds = new Map<number, number>();
  const closers = new Map<number, (reason: ToastCloseReason) => void>();
  const emit = () => listeners.forEach((l) => l());
  const stop = (id: number) => {
    timers.get(id)?.cancel();
    timers.delete(id);
  };
  const arm = (id: number, ms: number) => {
    timers.set(id, { cancel: schedule(() => close(id, "timeout"), ms), due: now() + ms });
  };

  /** Takes a toast off the list without telling anyone yet; returns who to tell. */
  function drop(id: number, reason: ToastCloseReason): (() => void) | null {
    if (!items.some((t) => t.id === id)) return null;
    stop(id);
    left.delete(id);
    holds.delete(id);
    items = items.filter((t) => t.id !== id);
    const told = closers.get(id);
    closers.delete(id);
    return told ? () => told(reason) : null;
  }

  function close(id: number, reason: ToastCloseReason): void {
    if (!items.some((t) => t.id === id)) return;
    const tell = drop(id, reason);
    emit();
    tell?.();
  }

  function dismiss(id: number): void {
    close(id, "dismissed");
  }

  function push(message: string, options: ToastOptions = {}): number {
    const tone = options.tone ?? "success";
    const duration = options.duration ?? TOAST_DURATION[tone];
    const id = ++seq;
    const told: Array<() => void> = [];
    const out = (gone: number) => {
      const tell = drop(gone, "replaced");
      if (tell) told.push(tell);
    };
    // The same sentence twice in a row is one toast, restarted, not a stack of copies.
    const same = items.find((t) => t.message === message && t.tone === tone);
    if (same) out(same.id);
    items = [...items, { id, message, tone, duration, ...(options.action ? { action: options.action } : {}) }];
    if (options.onClose) closers.set(id, options.onClose);
    // The oldest leave first once more than `max` are showing, but one still offering its action is the last to go.
    while (items.length > max) out((items.slice(0, -1).find((t) => !t.action) ?? items[0]).id);
    if (duration > 0) arm(id, duration);
    emit();
    told.forEach((tell) => tell());
    return id;
  }

  /** Runs a toast's action, once, while it is still offered, and closes it. A toast already gone runs nothing. */
  function act(id: number): void {
    const action = items.find((t) => t.id === id)?.action;
    if (!action) return;
    close(id, "action");
    action.onAction();
  }

  /** Holds a toast while the pointer is on it or focus is in it; its time runs again, from where it was, on release. */
  function hold(id: number): void {
    if (!items.some((t) => t.id === id)) return;
    const n = (holds.get(id) ?? 0) + 1;
    holds.set(id, n);
    const running = timers.get(id);
    if (n === 1 && running) {
      stop(id);
      left.set(id, Math.max(0, running.due - now()));
    }
  }

  function release(id: number): void {
    const n = (holds.get(id) ?? 0) - 1;
    if (n > 0) {
      holds.set(id, n);
      return;
    }
    holds.delete(id);
    const ms = left.get(id);
    if (ms === undefined || !items.some((t) => t.id === id)) return;
    left.delete(id);
    arm(id, Math.max(ms, TOAST_RESUME_MIN));
  }

  return {
    push,
    dismiss,
    act,
    hold,
    release,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot: (): ToastItem[] => items,
  };
}

const EMPTY: ToastItem[] = [];
/** The server draws no toast: what hydration agrees on. */
export const toastsServer = (): ToastItem[] => EMPTY;

export const toasts = createToastStore({
  max: 3,
  schedule: (run, ms) => {
    const t = setTimeout(run, ms);
    return () => clearTimeout(t);
  },
});

/**
 * Show a toast: `toast("تم الحفظ")`, `toast(apiMessage(code), { tone: "error" })`, or with an action:
 * `toast("تم حذف الإشعار", { tone: "info", duration: 4000, action: { label: "تراجع", onAction: undo },
 * onClose: (why) => why !== "action" && send() })`.
 */
export const toast = (message: string, options?: ToastOptions): number => toasts.push(message, options);
