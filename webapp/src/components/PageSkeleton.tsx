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
 * Deliberately generic — a title bar and a column of card-shaped blocks —
 * because the shell is the point, not a pixel-accurate ghost of each page.
 */
export function PageSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <main
      className="mx-auto max-w-2xl px-4 pb-16 pt-8"
      aria-busy="true"
      aria-label="جاري التحميل"
    >
      <div className="h-7 w-40 animate-pulse rounded-card bg-tint/60" />
      <div className="mt-2 h-4 w-64 animate-pulse rounded-card bg-tint/40" />
      <ul className="mt-6 flex flex-col gap-3">
        {Array.from({ length: rows }, (_, i) => (
          <li
            key={i}
            className="card h-24 animate-pulse"
            style={{ animationDelay: `${i * 80}ms` }}
          />
        ))}
      </ul>
    </main>
  );
}
