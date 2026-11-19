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
 * leaves on its own.
 */
export type ToastTone = "success" | "error" | "info";

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  /** How long it stays, in ms; 0 keeps it until dismissed. */
  duration: number;
}

export interface ToastOptions {
  tone?: ToastTone;
  duration?: number;
}

/** A refusal is read more slowly than a confirmation, so it stays longer. */
export const TOAST_DURATION: Record<ToastTone, number> = { success: 3200, info: 3600, error: 5600 };

type Schedule = (run: () => void, ms: number) => () => void;

export function createToastStore({ max = 3, schedule }: { max?: number; schedule: Schedule }) {
  let items: ToastItem[] = [];
  let seq = 0;
  const listeners = new Set<() => void>();
  const timers = new Map<number, () => void>();
  const emit = () => listeners.forEach((l) => l());
  const stop = (id: number) => {
    timers.get(id)?.();
    timers.delete(id);
  };

  function dismiss(id: number): void {
    if (!items.some((t) => t.id === id)) return;
    stop(id);
    items = items.filter((t) => t.id !== id);
    emit();
  }

  function push(message: string, options: ToastOptions = {}): number {
    const tone = options.tone ?? "success";
    const duration = options.duration ?? TOAST_DURATION[tone];
    const id = ++seq;
    // The same sentence twice in a row is one toast, restarted, not a stack of copies.
    const same = items.find((t) => t.message === message && t.tone === tone);
    if (same) {
      stop(same.id);
      items = items.filter((t) => t.id !== same.id);
    }
    items = [...items, { id, message, tone, duration }];
    // The oldest leave first once more than `max` are showing.
    while (items.length > max) {
      stop(items[0].id);
      items = items.slice(1);
    }
    if (duration > 0) timers.set(id, schedule(() => dismiss(id), duration));
    emit();
    return id;
  }

  return {
    push,
    dismiss,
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

/** Show a toast: `toast("تم الحفظ")`, `toast(apiMessage(code), { tone: "error" })`. */
export const toast = (message: string, options?: ToastOptions): number => toasts.push(message, options);
