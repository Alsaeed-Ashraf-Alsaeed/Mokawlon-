// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";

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
 *    own customer only (0305, the owner's answer AM), so the section stays and says who reads
 *    it, with the way to sign in;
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
          وصف المشروع يظهر للمقاولين بعد تسجيل الدخول.{" "}
          <Link href="/login" className="font-semibold text-accent">
            سجّل دخولك
          </Link>
        </p>
      ) : (
        <p className="whitespace-pre-line text-lede leading-relaxed text-ink-muted">
          {details}
        </p>
      )}
    </DetailSection>
  );
}
