// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import * as React from "react";

/**
 * A shared element across a route change (worker V12, 19 Nov 2026): a card's photo flies to the same photo on the
 * page it opens, and back again, so the reader sees one thing moving rather than one page swapped for another.
 *
 * Wrap the photo on both sides in `<Morph of={…}>`, each with the address of the thing it shows: the card its `href`,
 * the page its canonical path. The same address gives the same name, and React's `<ViewTransition>` pairs the photo
 * that leaves with the one that arrives and morphs one into the other (`share="morph"`: globals.css
 * `::view-transition-group(.morph)`). `default="none"`: alone — a page opened from anywhere else, a card whose page is
 * not the one opened, a refresh — it does nothing, so nothing animates that did not before.
 *
 * Where React has no `ViewTransition` (the tests' React), or the browser no view transitions, it is its children and
 * nothing else: the page renders and navigates exactly as before. It costs no script: `ViewTransition` is React's own,
 * and it names the photo only while a transition runs. Reduced motion stills it with every view transition
 * (globals.css). A morph pairs only when the page arrives in the commit that leaves the card: a page that shows a
 * loading state first simply plays its entrance instead.
 */
type Transition = React.ComponentType<{ name: string; share?: string; default?: string; children: React.ReactNode }>;

/**
 * React's ViewTransition, where this React has one. Read guarded: a module mock of "react" (vitest's, in the tests that
 * stand in its hooks) answers an export it lacks by throwing rather than with undefined, and the card's photo must still
 * draw there; it took the ad form's three test files down when it was read bare (V12's full suite, 19 Nov).
 */
const ViewTransition: Transition | undefined = (() => {
  try {
    return (React as unknown as { ViewTransition?: Transition }).ViewTransition;
  } catch {
    return undefined;
  }
})();

/**
 * The view-transition name for the thing at `address`: a CSS identifier (a name with `/`, `%` or a space would be
 * ignored, and an Arabic slug carries all three once encoded), the same however the address was escaped. FNV-1a over
 * the decoded address, 32 bits in base 36. A clash only matters between two things on one screen, at odds of one in
 * four billion per pair, and costs that one morph: the route still changes.
 */
export function morphName(address: string): string {
  let key = address;
  try {
    key = decodeURIComponent(address);
  } catch {
    // An address that does not decode is named as it is: it is still the same on both sides.
  }
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `morph-${hash.toString(36)}`;
}

export function Morph({ of: address, children }: { of: string; children: React.ReactNode }) {
  if (!ViewTransition) return <>{children}</>;
  return (
    <ViewTransition name={morphName(address)} share="morph" default="none">
      {children}
    </ViewTransition>
  );
}
