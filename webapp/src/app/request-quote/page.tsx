import type { Metadata } from "next";
import { QuoteRequestForm } from "@/components/QuoteRequestForm";

/** Static but for the query string the form reads, so there is nothing to
 *  revalidate. */
export const revalidate = 86400;

type Search = Promise<{
  service?: string;
  city?: string;
  min?: string;
  max?: string;
}>;

export const metadata: Metadata = {
  title: "اطلب عروض أسعار من مقاولين",
  description:
    "اشرح مشروعك مرة واحدة، ويصلك عروض أسعار من مقاولين في مدينتك متخصصين في نوع العمل المطلوب. مجاناً ودون وسيط.",
  alternates: { canonical: "/request-quote" },
};

/** A budget bound as the request document will accept it: finite, positive, and
 *  under the ceiling the rules enforce. Anything else is unstated, which is the
 *  honest reading of a hand-edited query string. */
function budgetParam(raw: string | undefined): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.round(n), 100_000_000);
}

export default async function RequestQuotePage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const { service, city, min, max } = await searchParams;

  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-8">
      <header className="mb-7 text-center">
        <h1 className="text-2xl font-bold leading-tight">اطلب عروض أسعار</h1>
        <p className="mx-auto mt-2 max-w-md leading-relaxed text-ink-muted">
          اشرح مشروعك مرة واحدة، ونوصله إلى مقاولين في مدينتك يعملون في نفس
          التخصص. أربع خطوات، ودون أي رسوم.
        </p>
      </header>

      <QuoteRequestForm
        initialService={service}
        initialCity={city}
        budgetMin={budgetParam(min)}
        budgetMax={budgetParam(max)}
      />
    </main>
  );
}
