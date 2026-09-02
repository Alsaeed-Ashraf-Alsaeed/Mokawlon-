import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { listContractors } from "@/lib/data/contractors";
import { cityCount, geoIndex, tradesInCity, SPELLING_VARIANTS } from "@/lib/data/geoIndex";
import { ContractorCard } from "@/components/ContractorCard";
import { TradeIcon } from "@/components/TradeIcon";
import { TRADES } from "@/lib/generated/services";
import { Reveal } from "@/components/motion/Reveal";
import { jsonLdScript } from "@/lib/safe";

export const revalidate = 3600;

type Params = { params: Promise<{ city: string }> };

/** Only cities that actually hold contractors get a page. */
export async function generateStaticParams() {
  const { cities } = await geoIndex();
  return cities
    .filter((c) => c.count >= 3)
    .slice(0, 120)
    .map((c) => ({ city: encodeURIComponent(c.city) }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const city = decodeURIComponent((await params).city);
  const count = await cityCount(city);
  if (!count) return { title: "مدينة غير موجودة", robots: { index: false } };
  return {
    title: `مقاولون في ${city}`,
    description: `${count} مقاول مسجّل في ${city}. تصفح حسب التخصص، اطلع على التقييمات، واطلب عرض سعر.`,
    alternates: { canonical: `/contractors/${encodeURIComponent(city)}` },
  };
}

export default async function CityPage({ params }: Params) {
  const city = decodeURIComponent((await params).city);
  const count = await cityCount(city);
  if (!count) notFound();

  const [{ workers }, trades] = await Promise.all([
    listContractors({ location: city, limit: 12 }),
    tradesInCity(city),
  ]);

  const variant = SPELLING_VARIANTS[city];
  const variantCount = variant ? await cityCount(variant) : 0;

  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "المقاولون", item: "/contractors" },
      { "@type": "ListItem", position: 2, name: city },
    ],
  };

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumbs) }} />

      <nav aria-label="مسار" className="text-sm text-ink-faint">
        <Link href="/contractors" className="hover:text-accent">المقاولون</Link>
        <span className="mx-1.5">/</span>
        <span className="text-ink-muted">{city}</span>
      </nav>

      <h1 className="mt-2 text-2xl font-bold">مقاولون في {city}</h1>
      <p className="mt-2 text-ink-muted">
        {count.toLocaleString("en-US")} مقاول مسجّل في {city}.
      </p>

      {/* Both spellings are canonical in an append-only list, and each holds
          real accounts. Cross-linking is the only way a visitor on one spelling
          reaches the contractors filed under the other. */}
      {variant && variantCount > 0 && (
        <p className="mt-2 text-sm text-ink-faint">
          يوجد أيضاً{" "}
          <Link href={`/contractors/${encodeURIComponent(variant)}`} className="text-accent">
            {variantCount} مقاول تحت «{variant}»
          </Link>
        </p>
      )}

      {trades.length > 0 && (
        <section className="mt-7">
          <h2 className="text-lg font-bold">التخصصات في {city}</h2>
          <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {trades.slice(0, 18).map((t, i) => {
              const meta = TRADES.find((x) => x.label === t.trade);
              return (
                <li key={t.trade}>
                  <Reveal index={i % 6}>
                    <Link
                      href={`/contractors/${encodeURIComponent(city)}/${encodeURIComponent(t.trade)}`}
                      className="card flex h-full items-center gap-2.5 p-2.5 transition-all duration-fast hover:-translate-y-0.5 hover:shadow-md"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-tint text-accent">
                        <TradeIcon icon={meta?.icon ?? ""} size={18} />
                      </span>
                      <span className="min-w-0 flex-1 text-sm leading-snug">
                        <span className="block truncate font-medium">{t.trade}</span>
                        <span className="text-xs text-ink-faint tabular-nums">{t.count}</span>
                      </span>
                    </Link>
                  </Reveal>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-lg font-bold">أحدث المقاولين</h2>
        <ul className="mt-3 flex flex-col gap-3">
          {workers.map((w, i) => (
            <ContractorCard key={w.phone} worker={w} index={i} />
          ))}
        </ul>
        <Link
          href={`/contractors?city=${encodeURIComponent(city)}`}
          className="mt-5 inline-block rounded-card border border-accent px-5 py-2.5 font-semibold text-accent transition-colors duration-fast hover:bg-tint"
        >
          عرض كل المقاولين في {city}
        </Link>
      </section>
    </main>
  );
}
