// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { Container } from "@/components/layout/Container";
import { Breadcrumbs, type Crumb } from "@/components/layout/Breadcrumbs";

/**
 * The band every page opens with.
 *
 * This is the single largest reason the site read as an app rather than a
 * website. Nearly every page began `<h1 className="text-xl font-bold">` — a
 * 20px title, flush left, sitting directly on the white page 24px under a 56px
 * bar. That is an `AppBar` title: on a phone the title *is* the chrome, so it
 * is small and it is one line. A web page has no chrome, so the header has to
 * be built rather than inherited, and 20px of bold text is not a page header,
 * it is a paragraph that happens to be bold.
 *
 * What a header band has to do, all of which was missing:
 *
 * * say where you are (`crumbs`) — most web arrivals are from search, into the
 *   middle of the site;
 * * state the page at display scale (`title`) — fluid `text-h1`, 30px on a
 *   phone up to 48px on a desktop;
 * * say what the page is for in a sentence (`lede`), because a listing of
 *   cards explains nothing on its own;
 * * carry the page's own action (`action`) where the eye already is, rather
 *   than floating it beside the heading as `/properties` did;
 * * separate itself from the content below it, which is what the tinted ground
 *   and the hairline do.
 *
 * `eyebrow` is the section label above the title — the category the page
 * belongs to, for pages where the trail alone is too quiet.
 */
export function PageHero({
  crumbs,
  eyebrow,
  title,
  lede,
  action,
  aside,
  meta,
  tone = "tint",
  width = "site",
}: {
  crumbs?: Crumb[];
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  lede?: React.ReactNode;
  /** The page's primary action, rendered at the end of the band. */
  action?: React.ReactNode;
  /** Anything that belongs beside the title on a wide viewport — a count, an
   *  icon plate, a small stat row. Stacks under the copy on a phone. */
  aside?: React.ReactNode;
  /** A quiet line under the lede: result counts, last updated, a rating. */
  meta?: React.ReactNode;
  tone?: "tint" | "plain" | "deep";
  width?: "site" | "wide" | "prose";
}) {
  const deep = tone === "deep";

  return (
    <section
      className={`relative isolate overflow-hidden ${
        deep
          ? "band-deep"
          : tone === "tint"
            ? "border-b border-line/60 bg-[linear-gradient(180deg,var(--color-surface)_0%,var(--color-ground)_65%)]"
            : "border-b border-line/60 bg-surface"
      }`}
    >
      {tone === "tint" && (
        /* The colour field, behind everything and inert to the pointer: the
           brand's mesh, two drifting blobs (composited transforms, no repaint),
           the hairline grid and a grain. It fades in below the header's line,
           so the top of the page is one white with the header at rest. */
        <div aria-hidden="true" className="absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,transparent,#000_7rem)]">
          <div className="aurora opacity-70" />
          <div className="grid-lines absolute inset-0 opacity-70" />
          <div className="grain-layer absolute inset-0" />
        </div>
      )}

      <Container
        width={width}
        className={`relative pb-[var(--section-y-tight)] pt-9 sm:pt-12 ${deep ? "text-white" : ""}`}
      >
        {crumbs && crumbs.length > 0 && (
          <div className="mb-5">
            <Breadcrumbs items={crumbs} tone={deep ? "onDark" : "default"} />
          </div>
        )}

        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            {eyebrow && (
              <p className={`eyebrow mb-3.5 ${deep ? "text-tint" : ""}`}>{eyebrow}</p>
            )}
            <h1 className={`text-balance text-h1 font-bold ${deep ? "text-white" : "text-ink"}`}>
              {title}
            </h1>
            {lede && (
              <p
                className={`mt-4 text-lede text-pretty ${
                  deep ? "text-white/75" : "text-ink-muted"
                }`}
              >
                {lede}
              </p>
            )}
            {meta && (
              <div
                className={`mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm ${
                  deep ? "text-white/60" : "text-ink-faint"
                }`}
              >
                {meta}
              </div>
            )}
          </div>

          {(action || aside) && (
            <div className="flex shrink-0 flex-col items-start gap-4 lg:items-end">
              {aside}
              {action}
            </div>
          )}
        </div>
      </Container>
    </section>
  );
}
