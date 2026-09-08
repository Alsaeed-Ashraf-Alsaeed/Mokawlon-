// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { Container } from "@/components/layout/Container";

/**
 * What a route shows while its server data is on the way.
 *
 * Every `loading.tsx` renders this. Without one, a dynamic page — every
 * `/me/*` route, every board with filters — held the connection open for the
 * full Firestore round trip before sending a byte, which on a Saudi mobile
 * link is a blank white screen for one to two seconds with no shell, no
 * header and no sign that anything is happening. `RouteProgress` covers
 * client-side navigations only; a cold URL or a shared link got nothing.
 *
 * ## Why it now has a shape
 *
 * The old one was a narrow column of four grey bars at `max-w-2xl`, which is
 * roughly nothing like any page it stood in for — so the skeleton and the real
 * page had different widths, different structures, and the swap between them
 * moved everything. A skeleton whose job is to say "the page is coming" should
 * be shaped like the page that is coming: a header band, then a grid of card
 * placeholders at the same measure and the same columns.
 *
 * `variant` picks between the two shapes the site actually has.
 */
export function PageSkeleton({
  rows = 6,
  variant = "grid",
}: {
  rows?: number;
  variant?: "grid" | "list";
}) {
  return (
    <div aria-busy="true" aria-label="جاري التحميل">
      {/* The header band. */}
      <div className="border-b border-line/60 bg-ground">
        <Container width="wide" className="pb-[var(--section-y-tight)] pt-12">
          <div className="h-3 w-24 animate-pulse rounded-full bg-tint/70" />
          <div className="mt-5 h-10 w-72 max-w-full animate-pulse rounded-2xl bg-tint/60" />
          <div className="mt-4 h-4 w-[34rem] max-w-full animate-pulse rounded-full bg-tint/40" />
          <div className="mt-2.5 h-4 w-[22rem] max-w-full animate-pulse rounded-full bg-tint/40" />
        </Container>
      </div>

      <Container width="wide" className="pb-20 pt-9">
        {/* The toolbar. */}
        <div className="flex flex-wrap gap-2.5 border-b border-line/60 pb-5">
          <div className="h-10 w-44 animate-pulse rounded-xl bg-tint/40" />
          <div className="h-10 w-44 animate-pulse rounded-xl bg-tint/40" />
        </div>

        <ul
          className={
            variant === "grid"
              ? "mt-9 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
              : "mt-9 flex flex-col gap-4"
          }
        >
          {Array.from({ length: rows }, (_, i) => (
            <li
              key={i}
              className={`panel animate-pulse ${variant === "grid" ? "h-64" : "h-24"}`}
              style={{ animationDelay: `${i * 70}ms` }}
            />
          ))}
        </ul>
      </Container>
    </div>
  );
}
