// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useSyncExternalStore } from "react";

/**
 * A media query, read the way hydration can agree with: the server's answer
 * (`server`, false unless said) on the server and on the first client render,
 * the browser's once hydrated, and again whenever it changes. The same shape
 * `CountUp` uses for reduced motion, for the reason it gives.
 */
export function useMediaQuery(query: string, server = false): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => server,
  );
}

export const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
/** A mouse or a trackpad: the only pointer a tilt or a magnet is for. */
export const FINE_POINTER = "(hover: hover) and (pointer: fine)";
/** Where a sheet stops being a bottom sheet (Tailwind's `sm`). */
export const WIDE = "(min-width: 640px)";

export const usePrefersReducedMotion = (): boolean => useMediaQuery(REDUCED_MOTION);
export const usePointerFine = (): boolean => useMediaQuery(FINE_POINTER);
