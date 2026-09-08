// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The two pieces every "this is working" state on the site is drawn from.
 *
 * They live in one file so the product has ONE spinner. Before this there
 * were three hand-rolled ones and a bare "..." string, which is how a site
 * ends up feeling like several sites.
 *
 * Not a client component: both are pure markup, so a server-rendered page can
 * draw a busy state without pulling anything across the boundary.
 */

/**
 * A bordered circle with one transparent edge, spun.
 *
 * CSS rather than an SVG: three properties, inherits `currentColor`, adds
 * nothing to the bundle, and `animate-spin` is already in the stylesheet.
 * Reduced motion collapses the duration through the global rule — it stops
 * turning and stays a ring, which still reads as "waiting".
 */
export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
    />
  );
}

/**
 * A button label that becomes a spinner while its action is in flight.
 *
 * Keeps the words rather than replacing them with dots: "..." on a submit
 * button says something is happening but not what, and on a slow connection
 * the thing a user most wants confirmed is that the button they pressed is
 * the one that is working. The spinner carries the motion, the label carries
 * the meaning, and `aria-live` tells a screen reader the state changed
 * without moving focus.
 */
export function BusyLabel({
  busy,
  children,
  busyText,
}: {
  busy: boolean;
  children: React.ReactNode;
  /** Overrides the label while busy — "جارٍ الإرسال…" where it reads better. */
  busyText?: React.ReactNode;
}) {
  return (
    <span className="inline-flex items-center justify-center gap-2">
      {busy && <Spinner className="size-4" />}
      <span aria-live="polite">{busy ? (busyText ?? children) : children}</span>
    </span>
  );
}
