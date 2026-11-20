// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { jsonLdScript } from "@/lib/safe";
import { abs } from "@/lib/site";

export type Crumb = { label: string; href?: string };

/**
 * Where you are, above the page title.
 *
 * The site had these on exactly three pages — the two city routes and the
 * trade route — hand-written as a `<nav>` with a literal slash between two
 * spans. Every other page dropped a visitor into a heading with no context,
 * which is a phone screen's assumption: on a phone you arrived by tapping and
 * a back gesture is always there, so the trail is redundant. On the web most
 * arrivals are from search, straight into the middle of the site, and the
 * trail is the only thing that says the page belongs to something larger.
 *
 * The separator is a chevron rather than a slash, and it is `aria-hidden` — a
 * screen reader reads the list, not the punctuation between it.
 */
export function Breadcrumbs({
  items,
  tone = "default",
  markup = true,
}: {
  items: Crumb[];
  /** `onDark` for the bands that sit on `--color-deep`. */
  tone?: "default" | "onDark";
  /** Emit the `BreadcrumbList` alongside the visible trail. On by default;
   *  `false` for trails behind a login, which no crawler will ever reach. */
  markup?: boolean;
}) {
  const muted = tone === "onDark" ? "text-white/55" : "text-ink-faint";
  const linked = tone === "onDark" ? "text-white/80 hover:text-white" : "hover:text-accent";
  const current = tone === "onDark" ? "text-white/90" : "text-ink-muted";

  // The same trail, for machines, emitted from the same array that draws it.
  // It lives here rather than on the pages because Google drops a
  // BreadcrumbList that disagrees with the visible trail, and four pages had
  // hand-written markup that had already drifted from what they rendered.
  // Deriving it means the two cannot disagree.
  //
  // A single crumb is not a trail, so it is skipped. `item` is absolute
  // because schema.org requires it — a relative URL is dropped silently rather
  // than reported as an error. The last crumb is the current page and carries
  // no href, which is what Google expects of the final element.
  const jsonLd =
    markup && items.length > 1
      ? {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: items.map((c, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: c.label,
            ...(c.href ? { item: abs(c.href) } : {}),
          })),
        }
      : null;

  return (
    <nav aria-label="مسار التنقل">
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
        />
      )}
      <ol className={`flex flex-wrap items-center gap-1.5 text-[13px] ${muted}`}>
        {items.map((item, i) => (
          <li key={`${item.label}-${i}`} className="flex items-center gap-1.5">
            {i > 0 && (
              <svg
                aria-hidden="true"
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="opacity-45"
              >
                {/* Points left: the trail advances toward the trailing edge in
                    an RTL document. */}
                <path d="M15 6l-6 6 6 6" />
              </svg>
            )}
            {item.href ? (
              <Link href={item.href} spinner={false} className={`relative before:absolute before:-inset-x-2 before:inset-y-[calc(50%-1.375rem)] before:content-[''] transition-colors duration-fast ${linked}`}>
                {item.label}
              </Link>
            ) : (
              <span aria-current="page" className={current}>
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
