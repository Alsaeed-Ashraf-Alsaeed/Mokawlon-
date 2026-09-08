// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { Container } from "@/components/layout/Container";

/**
 * The page's closing ask.
 *
 * The old version of this was `<section class="card bg-tint/40 p-6 text-center">`
 * — a pale card, the same width as the cards above it, at the end of a column
 * of cards. It read as one more list item rather than as the end of the page,
 * which is the failure mode of a design with only one surface: nothing can be
 * emphatic when everything is a card on white.
 *
 * Full bleed on the dark ground, so the page visibly ends and the last thing on
 * it is the one action the whole page exists to produce.
 */
export function CtaBand({
  eyebrow,
  title,
  body,
  primary,
  secondary,
}: {
  eyebrow?: string;
  title: React.ReactNode;
  body?: React.ReactNode;
  primary: { href: string; label: string };
  secondary?: { href: string; label: string };
}) {
  return (
    <section className="band-deep relative isolate overflow-hidden">
      {/* A soft light source at the leading edge — the top-right in an RTL
          document, which is where the eye starts. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 end-[-10%] -z-10 size-[34rem] rounded-full bg-[color-mix(in_srgb,var(--color-tint)_38%,transparent)] blur-[110px] animate-float-y"
      />
      <Container className="py-[var(--section-y)]">
        <div className="in-view mx-auto max-w-2xl text-center">
          {eyebrow && <p className="eyebrow mb-4 justify-center text-tint">{eyebrow}</p>}
          <h2 className="text-balance text-h2 font-bold text-white">{title}</h2>
          {body && (
            <p className="mx-auto mt-4 max-w-xl text-lede text-pretty text-white/70">{body}</p>
          )}
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <Link
              href={primary.href}
              className="btn bg-white text-accent-strong shadow-float hover:bg-tint"
            >
              {primary.label}
            </Link>
            {secondary && (
              <Link
                href={secondary.href}
                className="btn border border-white/25 text-white hover:border-white/60 hover:bg-white/10"
              >
                {secondary.label}
              </Link>
            )}
          </div>
        </div>
      </Container>
    </section>
  );
}
