// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The press that closes a popover reaches nothing under it, as the app's bottom sheet's barrier takes the tap that closes it
 * (showChatPlanSheet): the click that ends the same press is stopped at `target` (the document, capture phase) before anything
 * hears it. It is let go by that click, by a press that never became one (`pointercancel`: a scroll), by the next press, and by a
 * key, so a stale one never eats a later, unrelated click. Returns the letting go.
 */
export function swallowTap(target: EventTarget): () => void {
  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    done();
  };
  const done = () => {
    target.removeEventListener("click", swallow, CAPTURE);
    for (const type of RELEASE) target.removeEventListener(type, done, CAPTURE);
  };
  target.addEventListener("click", swallow, CAPTURE);
  for (const type of RELEASE) target.addEventListener(type, done, CAPTURE);
  return done;
}

/** The capture phase, written as options both ways: a bare `true` on one side and options on the other match in a browser, and
 *  not in every EventTarget (Node's). */
const CAPTURE = { capture: true } as const;

/** What lets a held tap go: a press that became no click, the next press, a key. */
const RELEASE = ["pointercancel", "pointerdown", "keydown"] as const;
