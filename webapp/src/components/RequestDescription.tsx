// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/** One block of a request's page: a heading, a rule, and the content. */
export function DetailSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="in-view">
      <h2 className="text-h3 font-bold">{title}</h2>
      <div className="mt-4 border-t border-line/60 pt-5">{children}</div>
    </section>
  );
}

/**
 * A project's description on its page — to every visitor, since the owner made it public (0316,
 * reversing 0305's gate):
 *
 *  - EMPTY (`''`): a customer who wrote no brief gets no section at all;
 *  - the text, as written.
 *
 * A component of its own so the choice is one decision a test renders
 * (`request-description.test.ts`) rather than a branch inside a server page no test renders.
 */
export function RequestDescription({ details }: { details: string }) {
  if (details === "") return null;
  return (
    <DetailSection title="تفاصيل المشروع">
      <p className="whitespace-pre-line text-lede leading-relaxed text-ink-muted">
        {details}
      </p>
    </DetailSection>
  );
}
