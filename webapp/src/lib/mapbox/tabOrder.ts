// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Takes a decorative map's own controls out of the keyboard's tab order, and leaves them exactly as they were for a finger or a mouse.
 *
 * The landing page's film is `aria-hidden` (a twenty-second camera move narrated to a screen reader is worse than silence), but Mapbox builds
 * its wordmark as a link and its credit as a button and links inside the same element, and a link or a button inside an `aria-hidden` element is
 * an accessibility fault: Tab lands on something the reader has been told is not there. The cure is `tabindex="-1"`, not `inert` or `display:none`,
 * because Mapbox's terms require the wordmark and the «i» to be on screen AND pressable (the app's fixE3; mapOrnaments.test.ts): `inert` would make
 * a press on them do nothing, and a hidden control is not on screen. With `tabindex="-1"` they are drawn, uncovered and pressable, and Tab goes past.
 *
 * Mapbox rewrites its credit's links whenever the style's sources change (`innerHTML`), so the controls it has at construction are not the ones it
 * will have: a childList observer on the map's container sets the same attribute on whatever is added later, and `stop()` disconnects it. Only the
 * attribute `tabindex="-1"` is ever written, and the observer does not watch attributes, so it cannot feed itself.
 */

/** What a keyboard can land on in Mapbox's markup: the wordmark's link, the credit's «i» button, the credit's links once it is open. */
export const REACHABLE = "a[href], button, input, select, textarea, [tabindex]";

/**
 * Sets `tabindex="-1"` on everything in `root` a keyboard can reach, now, and on whatever is added under it later, until the returned function is
 * called. `Observe` is the page's `MutationObserver` (a parameter so a test can stand one in); where there is none, the controls it has are handled
 * once and nothing later is.
 */
export function keepOutOfTabOrder(root: Element, Observe: typeof MutationObserver | undefined = globalThis.MutationObserver): () => void {
  const apply = (from: Element, andItself: boolean) => {
    if (andItself && from.matches(REACHABLE)) from.setAttribute("tabindex", "-1");
    for (const el of from.querySelectorAll(REACHABLE)) el.setAttribute("tabindex", "-1");
  };
  apply(root, false);
  if (!Observe) return () => {};
  const watching = new Observe((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType === 1) apply(node as Element, true);
      }
    }
  });
  watching.observe(root, { childList: true, subtree: true });
  return () => watching.disconnect();
}
