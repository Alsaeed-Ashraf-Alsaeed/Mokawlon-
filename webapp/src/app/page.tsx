import Link from "next/link";
import { listContractors } from "@/lib/data/contractors";
import { ContractorCard } from "@/components/ContractorCard";

/** The landing page. Revalidated hourly — it is mostly a shop window. */
export const revalidate = 3600;

export default async function Home() {
  const { workers } = await listContractors({ byRating: true, limit: 6 });

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16">
      <section className="pt-10 pb-6">
        <h1 className="text-3xl font-bold leading-tight text-balance">
          اعثر على مقاول موثوق
        </h1>
        <p className="mt-3 leading-relaxed text-ink-muted">
          تصفح المقاولين حسب التخصص والمدينة، اطلع على تقييمات عملاء سابقين،
          واطلب عرض سعر مباشرة.
        </p>

        <div className="mt-6 flex gap-2">
          <Link
            href="/contractors"
            className="rounded-card bg-accent px-5 py-3 font-semibold text-white transition-opacity duration-fast hover:opacity-90"
          >
            تصفح المقاولين
          </Link>
        </div>
      </section>

      {workers.length > 0 && (
        <section>
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-bold">الأعلى تقييماً</h2>
            <Link
              href="/contractors?sort=rating"
              className="text-sm text-accent"
            >
              عرض الكل
            </Link>
          </div>
          <ul className="mt-3 flex flex-col gap-3">
            {workers.map((w, i) => (
              <ContractorCard key={w.phone} worker={w} index={i} />
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
