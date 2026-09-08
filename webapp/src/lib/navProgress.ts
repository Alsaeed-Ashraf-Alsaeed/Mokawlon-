// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * How many navigations are in flight.
 *
 * `useLinkStatus` reports pending state for the link the user actually tapped,
 * but it can only be read from inside that `<Link>`. A progress bar has to live
 * at the top of the document, nowhere near it. This is the wire between the
 * two: each pending link increments, and the bar in the layout subscribes.
 *
 * A counter rather than a boolean because taps overlap — a second tap while the
 * first is still resolving must not end the bar early when the first settles.
 */
let count = 0;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

export function beginNav(): void {
  count += 1;
  emit();
}

export function endNav(): void {
  // Never below zero: a link unmounting mid-navigation (the drawer closing on
  // tap does exactly this) can otherwise run the cleanup twice.
  count = Math.max(0, count - 1);
  emit();
}

export function subscribeNav(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const navPending = (): boolean => count > 0;

/** The server has no navigation in flight, which is what stops a hydration
 *  mismatch on the first paint. */
export const navPendingServer = (): boolean => false;
