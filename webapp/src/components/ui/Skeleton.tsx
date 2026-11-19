// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { CSSProperties } from "react";

/**
 * Placeholders shaped like what is coming, so a page that is still reading
 * draws its own layout — a card where a card will be, three lines where a
 * paragraph will be — and nothing moves when the real thing replaces it.
 *
 * Pure markup (server components can draw them); the sheen is the `.skeleton`
 * class, a transform on a pseudo-element, still under reduced motion. Each
 * piece is `aria-hidden`; `SkeletonList` is the one `role="status"` and says
 * «جارٍ التحميل…» once, as the site's links do while a page loads.
 */
export function Skeleton({
  shape = "block",
  className = "",
  style,
}: {
  shape?: "block" | "line" | "circle" | "pill";
  className?: string;
  style?: CSSProperties;
}) {
  const radius =
    shape === "circle" ? "rounded-full aspect-square" : shape === "pill" ? "rounded-full" : shape === "line" ? "h-3.5 rounded-full" : "rounded-2xl";
  return <span aria-hidden="true" style={style} className={`skeleton block ${radius} ${className}`} />;
}

/** A paragraph's worth of lines, the last one short, as a paragraph's last line is. */
export function SkeletonText({ lines = 3, className = "" }: { lines?: number; className?: string }) {
  return (
    <span aria-hidden="true" className={`flex flex-col gap-2.5 ${className}`}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} shape="line" className={i === lines - 1 && lines > 1 ? "w-3/5" : "w-full"} />
      ))}
    </span>
  );
}

/** The site's card: a photo at the cards' 16:10, a title and a line under it. */
export function SkeletonCard({ media = true, lines = 2, className = "" }: { media?: boolean; lines?: number; className?: string }) {
  return (
    <span aria-hidden="true" className={`panel block overflow-hidden ${className}`}>
      {media && <Skeleton className="aspect-[16/10] w-full rounded-none" />}
      <span className="block space-y-3 p-5">
        <Skeleton shape="line" className="h-4 w-3/4" />
        <SkeletonText lines={lines} />
      </span>
    </span>
  );
}

/** A row: an avatar, a name and a line — a chat, a notice, a contractor. */
export function SkeletonRow({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`flex items-center gap-3.5 py-3 ${className}`}>
      <Skeleton shape="circle" className="size-11 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton shape="line" className="w-2/5" />
        <Skeleton shape="line" className="h-3 w-4/5" />
      </span>
    </span>
  );
}

/** A list of placeholders, announced once. `card` lays them out as the boards' grid does. */
export function SkeletonList({
  count = 6,
  variant = "card",
  className = "",
}: {
  count?: number;
  variant?: "card" | "row";
  className?: string;
}) {
  const grid = variant === "card" ? "grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3" : "flex flex-col divide-y divide-line/60";
  return (
    <div role="status" className={`${grid} ${className}`}>
      <span className="sr-only">جارٍ التحميل…</span>
      {Array.from({ length: count }, (_, i) =>
        variant === "card" ? <SkeletonCard key={i} /> : <SkeletonRow key={i} />,
      )}
    </div>
  );
}
