// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { Container } from "@/components/layout/Container";

/**
 * One band of the page.
 *
 * Every page on the site was a single flat column: `<h2 class="text-xl">` then
 * a card grid, then another `<h2>`, then another grid, all on the same white
 * ground with `mt-12` between them. Nothing said where one part of the page
 * ended and the next began, so the whole thing scanned as one continuous feed —
 * which is exactly what an app screen is, and exactly what a website is not.
 *
 * A section here owns its ground (`tone`), its rhythm (the fluid `--section-y`
 * rather than a fixed margin), and its heading block: eyebrow, title, a
 * subtitle, and the "see all" link pinned opposite the title instead of
 * floating in the same baseline row where it competed with the heading.
 */
export function Section({
  eyebrow,
  title,
  subtitle,
  href,
  hrefLabel = "عرض الكل",
  tone = "plain",
  width = "site",
  tight = false,
  id,
  children,
}: {
  eyebrow?: React.ReactNode;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Renders the trailing link. Omit for a section that is not a shelf. */
  href?: string;
  hrefLabel?: string;
  tone?: "plain" | "ground" | "warm" | "deep";
  width?: "site" | "wide" | "prose";
  /** Half the vertical rhythm, for two sections that belong together. */
  tight?: boolean;
  id?: string;
  children: React.ReactNode;
}) {
  const ground =
    tone === "ground"
      ? "bg-ground"
      : tone === "warm"
        ? "bg-ground-warm"
        : tone === "deep"
          ? "band-deep"
          : "bg-surface";

  const deep = tone === "deep";

  return (
    <section
      id={id}
      className={`${ground} ${deep ? "text-white" : ""}`}
      style={{
        paddingBlock: tight ? "var(--section-y-tight)" : "var(--section-y)",
      }}
    >
      <Container width={width}>
        {(title || eyebrow) && (
          <div className="in-view mb-9 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div className="max-w-2xl">
              {eyebrow && (
                <p className={`eyebrow mb-3 ${deep ? "text-tint" : ""}`}>{eyebrow}</p>
              )}
              {title && (
                <h2 className={`text-balance text-h2 font-bold ${deep ? "text-white" : ""}`}>
                  {title}
                </h2>
              )}
              {subtitle && (
                <p
                  className={`mt-2.5 leading-relaxed text-pretty ${
                    deep ? "text-white/70" : "text-ink-muted"
                  }`}
                >
                  {subtitle}
                </p>
              )}
            </div>

            {href && (
              <Link
                href={href}
                spinner={false}
                className={`link-rule shrink-0 pb-1 text-sm font-semibold before:absolute before:inset-x-0 before:inset-y-[calc(50%-1.375rem)] before:content-[''] ${
                  deep ? "text-tint" : "text-accent"
                }`}
              >
                {hrefLabel}
                <svg
                  aria-hidden="true"
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M15 6l-6 6 6 6" />
                </svg>
              </Link>
            )}
          </div>
        )}

        {children}
      </Container>
    </section>
  );
}
