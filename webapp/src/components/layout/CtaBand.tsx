// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { Container } from "@/components/layout/Container";
import { Magnetic } from "@/components/ui/Magnetic";

/**
 * The page's closing ask.
 *
 * The old version of this was `<section class="card bg-tint/40 p-6 text-center">`
 * — a pale card, the same width as the cards above it, at the end of a column
 * of cards. It read as one more list item rather than as the end of the page,
 * which is the failure mode of a design with only one surface: nothing can be
 * emphatic when everything is a card on white.
 *
 * Full bleed on the deep mesh with a grain, so the page visibly ends and the
 * last thing on it is the one action the whole page exists to produce: the
 * title at display scale, a light drifting behind it, the actions magnetic for a
 * mouse.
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
    <section className="mesh-deep grain relative isolate overflow-hidden">
      {/* A soft light source at the leading edge — the top-right in an RTL
          document, which is where the eye starts. A radial gradient, not a
          blurred disc, so its drift is a plain transform. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-56 end-[-12%] -z-10 size-[44rem] rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--color-tint)_42%,transparent),transparent)] animate-float-y"
      />
      <div aria-hidden="true" className="dot-grid absolute inset-0 -z-10 opacity-40 [background-image:radial-gradient(circle_at_1px_1px,rgb(187_222_192/0.3)_1px,transparent_0)]" />
      <Container className="py-[var(--section-y)]">
        <div className="in-view mx-auto max-w-3xl text-center">
          {eyebrow && <p className="eyebrow mb-5 justify-center text-tint">{eyebrow}</p>}
          <h2 className="text-balance text-h1 font-extrabold text-white">{title}</h2>
          {body && (
            <p className="mx-auto mt-5 max-w-xl text-lede text-pretty text-white/70">{body}</p>
          )}
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Magnetic>
              <Link
                href={primary.href}
                className="btn bg-white text-accent-strong shadow-float hover:bg-tint"
              >
                {primary.label}
              </Link>
            </Magnetic>
            {secondary && (
              <Magnetic>
                <Link
                  href={secondary.href}
                  className="btn border border-white/25 bg-white/[0.04] text-white hover:border-white/60 hover:bg-white/10"
                >
                  {secondary.label}
                </Link>
              </Magnetic>
            )}
          </div>
        </div>
      </Container>
    </section>
  );
}
