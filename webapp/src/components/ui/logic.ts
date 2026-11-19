// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The decisions the `ui/` primitives make, as plain functions: no React, no DOM,
 * so each is tested on its own (`src/lib/__tests__/uiPrimitives.test.ts`) and a
 * component is only the wiring around it.
 */
import { FAST, SPRING, seconds } from "@/lib/motion";

// ---- The morphing button -----------------------------------------------------

/** label → spinner → ✓ with its message, or back to the label after a refusal. */
export type MorphState = "idle" | "busy" | "done" | "error";
export type MorphEvent = "start" | "succeed" | "fail" | "settle" | "reset";

/**
 * One step of the button's state. Only a running action can end, so a stray
 * `succeed` from a request that outlived its button changes nothing, and a press
 * while busy or while the ✓ shows is not a second action.
 */
export function morphNext(state: MorphState, event: MorphEvent): MorphState {
  if (event === "reset") return "idle";
  switch (state) {
    case "idle":
      return event === "start" ? "busy" : "idle";
    case "busy":
      return event === "succeed" ? "done" : event === "fail" ? "error" : "busy";
    case "done":
    case "error":
      return event === "settle" ? "idle" : state;
  }
}

/** Whether a press may start the action in this state. */
export const morphAccepts = (state: MorphState): boolean => state === "idle";

// ---- Keyboard ------------------------------------------------------------------

/**
 * Where Tab goes from the element at `index` of `count` focusable elements
 * inside a modal: round to the other end at either edge, or `null` to let the
 * browser move focus itself. `index` is -1 when focus is outside the modal
 * (on the panel itself), which sends Tab to the first and Shift+Tab to the last.
 */
export function trapFocus(index: number, count: number, shift: boolean): number | null {
  if (count === 0) return null;
  if (index < 0) return shift ? count - 1 : 0;
  if (shift && index === 0) return count - 1;
  if (!shift && index === count - 1) return 0;
  return null;
}

/**
 * Roving focus in a row of tabs or chips. In a right-to-left document the
 * row starts on the right, so ArrowLeft is "next" — the arrow points where
 * reading goes. Home and End jump to the ends; anything else is not ours.
 */
export function rovingIndex(current: number, key: string, count: number, rtl: boolean): number | null {
  if (count === 0) return null;
  const next = rtl ? "ArrowLeft" : "ArrowRight";
  const previous = rtl ? "ArrowRight" : "ArrowLeft";
  if (key === next) return (current + 1) % count;
  if (key === previous) return (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

// ---- Pointer -------------------------------------------------------------------

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * The tilt for a pointer over a card: up to `max` degrees, the near edge
 * dipping toward the pointer, and the light's position in percent of the box.
 * A pointer outside the box is clamped to its edge.
 */
export function tiltFromPointer(x: number, y: number, box: Box, max: number) {
  const px = box.width > 0 ? Math.min(1, Math.max(0, (x - box.left) / box.width)) : 0.5;
  const py = box.height > 0 ? Math.min(1, Math.max(0, (y - box.top) / box.height)) : 0.5;
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    /** rotateX: the top comes forward when the pointer is near the top. */
    rx: round((0.5 - py) * 2 * max),
    /** rotateY: the right side comes forward when the pointer is on the right. */
    ry: round((px - 0.5) * 2 * max),
    spotX: Math.round(px * 100),
    spotY: Math.round(py * 100),
  };
}

/**
 * How far a magnetic control leans toward the pointer: a share of the
 * distance from its centre, capped, so it follows without leaving its place.
 */
export function magneticOffset(x: number, y: number, box: Box, strength: number, cap: number) {
  const dx = (x - (box.left + box.width / 2)) * strength;
  const dy = (y - (box.top + box.height / 2)) * strength;
  const length = Math.hypot(dx, dy);
  const scale = length > cap && length > 0 ? cap / length : 1;
  const round = (n: number) => Math.round(n * 10) / 10;
  return { x: round(dx * scale), y: round(dy * scale) };
}

// ---- Sheets and dialogs --------------------------------------------------------

export type SheetPlacement = "side" | "bottom";

/**
 * How a sheet arrives. A side sheet slides in from the reading-start side — the
 * right in this document — and a bottom sheet rises from below, both on the
 * `sheet` spring. Reduced motion keeps only the fade, as the app does: the
 * sheet still says it opened, it just does not travel.
 */
export function sheetMotion(placement: SheetPlacement, reduced: boolean, rtl = true) {
  if (reduced) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0 },
      transition: { duration: seconds(FAST) },
    };
  }
  const away = placement === "bottom" ? { y: "100%" } : { x: rtl ? "100%" : "-100%" };
  const home = placement === "bottom" ? { y: 0 } : { x: 0 };
  return { initial: away, animate: home, exit: away, transition: SPRING.sheet };
}

/** A dialog grows in from slightly small, on the same spring; reduced motion fades. */
export function dialogMotion(reduced: boolean) {
  if (reduced) return sheetMotion("bottom", true);
  return {
    initial: { opacity: 0, scale: 0.94, y: 12 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: { opacity: 0, scale: 0.96, y: 8 },
    transition: SPRING.sheet,
  };
}

/**
 * Alt+T among the toasts: the key's place, not its letter, so it is the same key on an Arabic layout (which types
 * «ف» there). Alt alone: Ctrl+Alt is AltGr on many keyboards, and Cmd+Alt+T is the browser's.
 */
export const isToastKey = (e: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; code: string }): boolean =>
  e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyT";

/** Where Alt+T lands: the newest toast that offers an action, at its action; else the newest toast, at its close. */
export function toastKeyTarget(items: ReadonlyArray<{ id: number; action?: unknown }>): { id: number; part: "action" | "close" } | null {
  for (let i = items.length - 1; i >= 0; i--) if (items[i].action) return { id: items[i].id, part: "action" };
  return items.length ? { id: items[items.length - 1].id, part: "close" } : null;
}

/** Focus sits in the toast `at` (its id as the DOM carries it), which is no longer on the list: it has to be given back. */
export const focusOrphaned = (at: string | null, items: ReadonlyArray<{ id: number }>): boolean =>
  at !== null && !items.some((t) => String(t.id) === at);

/**
 * The share of the window a sticky bar may cover. A board's filters on a phone stack into a column — four selects
 * and the tabs are 268px of an 844px screen, with the header 40% — and a slab that size held over the results hides
 * what the filters are for. Past this share the bar lies in the page and scrolls away with it; under it, it sticks.
 */
export const STICKY_SHARE = 0.25;

/** Whether a bar `barPx` tall may stick in a window `viewportPx` tall. A window not measured yet (0) lets it stick. */
export const barSticks = (barPx: number, viewportPx: number): boolean =>
  viewportPx <= 0 || barPx <= viewportPx * STICKY_SHARE;
