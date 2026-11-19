// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The app's motion vocabulary, ported from `mobile-app/lib/styles/motion.dart`.
 *
 * The Dart file exists because durations were once written as bare numbers at
 * every call site — 120, 220, 300, 700, 1100 ms with four different curves — so
 * nothing felt like it belonged to the same product. That reasoning survives
 * the port: every animation on the website routes through these, and none of
 * them invents its own timing.
 *
 * Durations are milliseconds here and seconds in `spring`/`tween` config,
 * because `motion` takes seconds. Convert through {@link seconds} rather than
 * writing a second set of numbers that can drift from the first.
 */

/** Press feedback, chip toggles — anything that must feel instant. */
export const FAST = 140;

/** The default. Card entrances, cross-fades, expanding sections. */
export const MEDIUM = 260;

/** Page transitions and anything crossing a large distance. */
export const SLOW = 340;

/** Deliberate, once-per-screen moments: an empty state settling in. */
export const DELIBERATE = 520;

/** One sweep of a loading shimmer. */
export const SHIMMER = 1250;

/** Delay between neighbouring items in a staggered list. */
export const STAGGER = 55;

/**
 * Items past this position animate together instead of trailing further and
 * further behind — a list of thirty must not take two seconds to appear.
 */
export const MAX_STAGGER_INDEX = 6;

/**
 * How far a page travels during a route transition, in pixels.
 * Deliberately small: a full-width slide reads as sluggish next to a short,
 * fast one. (`AppPageRoute._travel`)
 */
export const PAGE_TRAVEL = 40;

/**
 * Flutter's curves as cubic-bezier control points.
 *
 * `emphasized` is Material 3's emphasized curve, written in Dart as
 * `Cubic(0.2, 0, 0, 1)` — a firm start and a long settle, used where the
 * movement itself is the point.
 */
export const EASE = {
  /** Decelerating. The workhorse: things arriving on screen. (easeOutCubic) */
  enter: [0.215, 0.61, 0.355, 1],
  /** Accelerating. Things leaving. (easeInCubic) */
  exit: [0.55, 0.055, 0.675, 0.19],
  /** Material 3 emphasized. */
  emphasized: [0.2, 0, 0, 1],
  /** Gentle overshoot, for something appearing from nothing. (easeOutBack) */
  pop: [0.34, 1.56, 0.64, 1],
  /** The long settling ease-out of the web layer (expo out); `--ease-glide`. */
  glide: [0.16, 1, 0.3, 1],
} as const;

/**
 * Springs, for `motion/react` — the physical half of the vocabulary, added for
 * the site's 2026 layer (19 Nov 2026). A spring is what makes a sheet or a
 * sliding indicator feel like an object rather than a timed fade: it keeps the
 * velocity it was given and settles instead of stopping. Three, each with a
 * job, so no call site tunes its own:
 *
 *  * `sheet` — drawers, bottom sheets, dialogs. Arrives fast, settles with no
 *    visible wobble: a panel that bounces reads as loose.
 *  * `snappy` — indicators that slide between items (tabs, chips, the nav's
 *    active pill). Stiff, so the indicator is where the pointer is.
 *  * `soft` — one gentle overshoot, for something appearing from nothing (a
 *    toast, the morphing button's ✓). `--ease-spring` is its CSS twin.
 *
 * Every consumer pairs these with `useReducedMotion`, and falls back to an
 * opacity tween of {@link FAST} when it is set.
 */
export const SPRING = {
  sheet: { type: "spring", stiffness: 420, damping: 42, mass: 0.9 },
  snappy: { type: "spring", stiffness: 520, damping: 40 },
  soft: { type: "spring", stiffness: 320, damping: 24 },
} as const;

/** Milliseconds to seconds, for `motion`'s transition config. */
export const seconds = (ms: number): number => ms / 1000;

/**
 * The stagger delay for an item at `index`, capped so long lists stay quick.
 * Mirrors the `min(index, maxStaggerIndex)` rule in the Flutter list builders.
 */
export const staggerDelay = (index: number): number =>
  Math.min(index, MAX_STAGGER_INDEX) * STAGGER;

/**
 * The app's page transition: a shared-axis slide along the reading direction,
 * paired with a fade.
 *
 * The incoming page enters from the leading edge and the outgoing one steps
 * back off the trailing edge, so a push and a pop are visibly opposite. The app
 * is entirely RTL, and the Dart deliberately reads `Directionality` rather than
 * hard-coding a direction — a left-to-right slide would have every screen
 * arriving from the wrong side. `sign` carries that decision here.
 */
export const RTL_SIGN = 1;

export const pageTransition = {
  initial: { opacity: 0, x: PAGE_TRAVEL * -RTL_SIGN },
  animate: { opacity: 1, x: 0 },
  // The outgoing page travels 0.6x the incoming distance and fades only to
  // 0.65, not to nothing. Both matter: the shorter travel is what reads as
  // depth rather than as two sheets swapping, and a page that faded fully out
  // would leave a blank frame mid-transition.
  exit: { opacity: 0.65, x: PAGE_TRAVEL * 0.6 * -RTL_SIGN },
  transition: { duration: seconds(SLOW), ease: EASE.emphasized },
} as const;

/** Going back is quicker than going forward: 260 ms against 340 ms. */
export const pageTransitionBack = {
  ...pageTransition,
  transition: { duration: seconds(MEDIUM), ease: EASE.exit },
} as const;
