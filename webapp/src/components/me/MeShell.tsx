// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { MeNav } from "@/components/me/MeNav";
import { Container } from "@/components/layout/Container";

/**
 * The frame every page under `/me` renders inside.
 *
 * It was a `max-w-2xl` column with a two-item breadcrumb and a heading. That is
 * a phone screen: one thing at a time, and the only way to anything else is
 * back. A web account area is a rail beside the content, so thirteen sections
 * are one click apart instead of two, and so a signed-in visitor can see at a
 * glance what the account even holds.
 *
 * The heading stays at `text-h2` rather than the public pages' `text-h1`: these
 * are utility screens inside an application, and shouting the word "الإعدادات"
 * at 48px would be a different kind of wrong from the one this fixes.
 */
export function MeShell({
  title,
  children,
  action,
  lede,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  lede?: React.ReactNode;
}) {
  return (
    <main>
      <Container
        width="wide"
        className="grid gap-10 pb-[var(--section-y)] pt-8 lg:grid-cols-[15rem_minmax(0,1fr)]"
      >
        <MeNav />

        <div className="min-w-0">
          <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line/70 pb-6">
            <div className="min-w-0">
              <h1 className="text-h2 font-extrabold">{title}</h1>
              {lede && (
                <p className="mt-2 max-w-xl leading-relaxed text-ink-muted">{lede}</p>
              )}
            </div>
            {action}
          </header>

          <div className="pt-7">{children}</div>
        </div>
      </Container>
    </main>
  );
}

/** An empty state that says what to do next, not just that there is nothing. */
export function Empty({ text, cta }: { text: string; cta?: React.ReactNode }) {
  return (
    <div className="rounded-panel border border-dashed border-line px-6 py-14 text-center">
      <p className="text-ink-muted">{text}</p>
      {cta && <div className="mt-6">{cta}</div>}
    </div>
  );
}
