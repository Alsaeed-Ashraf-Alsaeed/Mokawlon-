import { AppLink as Link } from "@/components/nav/AppLink";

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
}: {
  items: Crumb[];
  /** `onDark` for the bands that sit on `--color-deep`. */
  tone?: "default" | "onDark";
}) {
  const muted = tone === "onDark" ? "text-white/55" : "text-ink-faint";
  const linked = tone === "onDark" ? "text-white/80 hover:text-white" : "hover:text-accent";
  const current = tone === "onDark" ? "text-white/90" : "text-ink-muted";

  return (
    <nav aria-label="مسار التنقل">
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
              <Link href={item.href} spinner={false} className={`transition-colors duration-fast ${linked}`}>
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
