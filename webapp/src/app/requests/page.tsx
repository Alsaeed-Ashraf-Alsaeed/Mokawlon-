import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { listRequestsCached } from "@/lib/data/requests";
import { RequestCard } from "@/components/RequestCard";
import { TOP_TRADES, TRADES } from "@/lib/generated/services";
import { PLACES } from "@/lib/cities";
import { FilterSelect } from "@/components/FilterSelect";
import { Suspense } from "react";

/**
 * Requests turn over faster than anything else on the site — a job posted this
 * morning is the whole point of the page — so `listRequestsCached` holds the
 * shortest window of the three listings.
 *
 * No `export const revalidate`: this route reads `searchParams` and is therefore
 * dynamic, which is exactly what made the export that used to sit here dead.
 */

type Search = Promise<{
  service?: string;
  city?: string;
  status?: string;
  after?: string;
}>;

export const metadata: Metadata = {
  title: "طلبات المشاريع",
  description:
    "مشاريع يبحث أصحابها عن مقاولين لتنفيذها. تصفح الطلبات المفتوحة حسب التخصص والمدينة، وقدّم عرض سعرك.",
  alternates: { canonical: "/requests" },
};

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const { service, city, status, after } = await searchParams;
  const showAll = status === "all";

  const { requests, nextCursor } = await listRequestsCached({
    service: service ?? null,
    location: city ?? null,
    status: showAll ? "any" : "open",
    cursor: after ?? null,
  });

  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    if (service) p.set("service", service);
    if (city) p.set("city", city);
    if (status) p.set("status", status);
    for (const [k, v] of Object.entries(extra)) {
      if (v === undefined) p.delete(k);
      else p.set(k, v);
    }
    const s = p.toString();
    return s ? `/requests?${s}` : "/requests";
  };

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 pt-6">
      <h1 className="text-xl font-bold">طلبات المشاريع</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
        مشاريع نشرها عملاء ويبحثون عن مقاول لتنفيذها. اختر تخصصك وقدّم عرضك من
        داخل التطبيق.
      </p>

      {/* `useSearchParams` in a client child needs the boundary, or the whole
          route opts out of static prerendering — same reason as AccountMenu. */}
      <Suspense>
        <div className="mt-4 flex max-w-2xl flex-col gap-2 sm:flex-row">
          <FilterSelect
            param="service"
            options={TRADES.map((t) => t.label)}
            allLabel="كل التخصصات"
            label="التخصص"
            basePath="/requests"
          />
          <FilterSelect
            param="city"
            options={PLACES}
            allLabel="كل المدن"
            label="المدينة"
            basePath="/requests"
          />
        </div>
      </Suspense>

      <nav className="mt-3 flex flex-wrap gap-2 text-sm" aria-label="تصفية">
        <Chip href={qs({ status: undefined, after: undefined })} active={!showAll}>
          المفتوحة
        </Chip>
        <Chip href={qs({ status: "all", after: undefined })} active={showAll}>
          الكل
        </Chip>
      </nav>

      <nav
        className="mt-2 flex flex-wrap gap-2 text-sm"
        aria-label="تصفية حسب التخصص"
      >
        <Chip
          href={qs({ service: undefined, after: undefined })}
          active={!service}
        >
          كل التخصصات
        </Chip>
        {TOP_TRADES.map((t) => (
          <Chip
            key={t}
            href={qs({ service: t, after: undefined })}
            active={service === t}
          >
            {t}
          </Chip>
        ))}
      </nav>

      {requests.length === 0 ? (
        <div className="mt-12 text-center">
          <p className="text-ink-faint">لا توجد طلبات مطابقة</p>
          <Link
            href="/request-quote"
            className="mt-4 inline-block rounded-card bg-accent px-6 py-3 font-semibold text-white"
          >
            انشر طلبك
          </Link>
        </div>
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* Keyed by date alone, not by owner. React keys are serialised into
              the streaming payload embedded in the HTML, so `phone:date` here
              would publish the very numbers `requestSlugFor` keeps out of the
              URL — on the one page that lists all of them at once. The date is
              already the unique id. */}
          {requests.map((r, i) => (
            <RequestCard key={r.date} request={r} index={i} />
          ))}
        </ul>
      )}

      {nextCursor && (
        <div className="mt-6 text-center">
          <Link
            href={qs({ after: nextCursor })}
            className="inline-block rounded-card border border-accent px-6 py-2.5 font-semibold text-accent"
          >
            عرض المزيد
          </Link>
        </div>
      )}

      <section className="card mt-10 bg-tint/40 p-5 text-center">
        <h2 className="font-bold">لديك مشروع؟</h2>
        <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-ink-muted">
          انشر طلبك مرة واحدة، ويصلك عروض من مقاولين في مدينتك.
        </p>
        <Link
          href="/request-quote"
          className="mt-4 inline-block rounded-card bg-accent px-6 py-2.5 font-semibold text-white"
        >
          اطلب عروض أسعار
        </Link>
      </section>
    </main>
  );
}

function Chip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`rounded-pill px-3 py-1.5 transition-colors duration-fast ${
        active ? "bg-accent text-white" : "bg-tint text-accent"
      }`}
    >
      {children}
    </Link>
  );
}
