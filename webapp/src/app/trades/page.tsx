import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { TRADES } from "@/lib/generated/services";
import { TradeIcon } from "@/components/TradeIcon";
import { Reveal } from "@/components/motion/Reveal";

/**
 * Browse by trade.
 *
 * A new surface rather than a ported one: the app filters contractors by
 * service through a picker inside the directory, which is right for a phone but
 * invisible to a crawler. As pages, the 80 trades become 80 entry points that
 * each rank for their own query — "كهربائي الرياض" is a search people make and
 * a directory homepage never answers.
 */
export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "تخصصات المقاولين",
  description:
    "تصفح المقاولين حسب التخصص: مقاول عام، تشطيب، عظم بالمواد، كهربائي، سباك، دهان وغيرها.",
  alternates: { canonical: "/trades" },
};

export default function TradesPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 pb-16 pt-8">
      <h1 className="text-2xl font-bold">التخصصات</h1>
      <p className="mt-2 leading-relaxed text-ink-muted">
        اختر التخصص الذي تحتاجه لعرض المقاولين المسجّلين تحته.
      </p>

      <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {TRADES.map((t, i) => (
          <li key={t.label}>
            <Reveal index={i % 6}>
              <Link
                href={`/trades/${encodeURIComponent(t.label)}`}
                className="card flex h-full items-center gap-2.5 p-3 transition-all duration-fast hover:-translate-y-0.5 hover:shadow-md"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-tint text-accent">
                  <TradeIcon icon={t.icon} />
                </span>
                <span className="text-sm font-medium leading-snug">{t.label}</span>
              </Link>
            </Reveal>
          </li>
        ))}
      </ul>
    </main>
  );
}
