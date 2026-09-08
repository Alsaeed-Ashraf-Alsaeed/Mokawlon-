// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useSyncExternalStore } from "react";

/** Nothing to subscribe to — the value is constant per environment. */
const noop = () => () => {};

/**
 * False during the server render and the first client render, true after.
 *
 * The obvious `useState(false)` + `useEffect(() => setMounted(true))` does the
 * same job and is what `react-hooks/set-state-in-effect` exists to flag: it
 * schedules a second render pass to learn something React already knows.
 * `useSyncExternalStore`'s two getters *are* the client/server distinction, so
 * this reads it directly and stays hydration-safe.
 */
export const useHydrated = (): boolean =>
  useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
