// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A loader held for `ttlMs`, shared by concurrent callers, and not kept on failure — so
 * a failed read fails its request and the next one reads again, rather than a stale
 * failure or an empty answer being served for the whole window.
 */
export function makeHeld<T>(load: () => Promise<T>, ttlMs: number, now: () => number = Date.now): () => Promise<T> {
  let held: Promise<T> | undefined;
  let at = 0;
  return () => {
    if (!held || now() - at >= ttlMs) {
      at = now();
      held = load().catch((err: unknown) => { held = undefined; throw err; });
    }
    return held;
  };
}
