// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The five-star rating, matching `flutter_rating_bar` as the app configures it.
 *
 * Drawn as SVG rather than text glyphs so half-stars are possible and the shape
 * does not change with the user's font.
 *
 * The accessible name lives on `role="img"`, not on a bare `<span>`: a span has
 * an implicit role of `generic`, which does not support naming, so an
 * `aria-label` on one is discarded and the whole rating announces as nothing.
 * The review count sits *outside* that element so it is read as its own text
 * rather than being swallowed into the image's name.
 */

interface Props {
  /** 0–5. Clamped, because stored ratings have historically included NaN. */
  value: number;
  /** Star edge length in px. */
  size?: number;
  count?: number | null;
  /** The gold fills in from the first star to the last when drawn (the ratings pages' `mk-star-*`, RatingsMotion): two
   *  transforms that cancel over the stars, so the window moves and the stars stay put. Off by default. */
  animated?: boolean;
}

export const STAR_PATH =
  "M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z";

export function Stars({ value, size = 16, count = null, animated = false }: Props) {
  const safe = Number.isFinite(value) ? Math.min(5, Math.max(0, value)) : 0;
  const pct = (safe / 5) * 100;

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        role="img"
        aria-label={`التقييم ${safe.toFixed(1)} من 5`}
        className="relative inline-block shrink-0"
        style={{ width: size * 5, height: size }}
      >
        {/* The empty track, then the filled portion clipped over it. In RTL the
            fill must start from the right, hence `inset-inline-start`. */}
        <StarRow size={size} className="text-line" />
        <span
          className={`absolute inset-y-0 overflow-hidden${animated ? " mk-star-window" : ""}`}
          style={{ insetInlineStart: 0, width: `${pct}%` }}
        >
          {animated ? (
            <span className="mk-star-content block h-full w-full">
              <StarRow size={size} className="text-amber-400" />
            </span>
          ) : (
            <StarRow size={size} className="text-amber-400" />
          )}
        </span>
      </span>
      {count !== null && (
        <span className="text-xs tabular-nums text-ink-faint">
          <span aria-hidden="true">({count})</span>
          <span className="sr-only">من {count} تقييم</span>
        </span>
      )}
    </span>
  );
}

function StarRow({ size, className }: { size: number; className: string }) {
  return (
    <span className={`flex ${className}`} style={{ height: size }} aria-hidden="true">
      {Array.from({ length: 5 }, (_, i) => (
        <svg
          key={i}
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="currentColor"
          className="shrink-0"
        >
          <path d={STAR_PATH} />
        </svg>
      ))}
    </span>
  );
}
