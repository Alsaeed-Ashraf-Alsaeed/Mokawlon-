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
 * A project's description on its page, in the one of three states it is in:
 *
 *  - WITHHELD (`null`): the database gives the description to a contractor and the project's
 *    own customer only (0305, the owner's answer AM), so the section stays and says who reads it
 *    and where. IN THE APP, and with no sign-in link (rev, H5-0a): the website reads Postgres as
 *    nobody, so a contractor who signed in here would still see this line — a link to /login
 *    promised what the site cannot yet do. The link comes with the website's own sign-in on the
 *    new platform;
 *  - EMPTY (`''`): a customer who wrote no brief gets no section at all;
 *  - the text, as written.
 *
 * A component of its own so the three are one decision a test renders
 * (`request-description.test.ts`) rather than a branch inside a server page no test renders.
 */
export function RequestDescription({ details }: { details: string | null }) {
  if (details === "") return null;
  return (
    <DetailSection title="تفاصيل المشروع">
      {details === null ? (
        <p className="leading-relaxed text-ink-muted">
          وصف المشروع يظهر للمقاولين المسجّلين في تطبيق مقاولون.
        </p>
      ) : (
        <p className="whitespace-pre-line text-lede leading-relaxed text-ink-muted">
          {details}
        </p>
      )}
    </DetailSection>
  );
}
