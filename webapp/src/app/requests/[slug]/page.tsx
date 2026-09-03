import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound } from "next/navigation";
import { getRequestByDate } from "@/lib/data/requests";
import {
  budgetLabel,
  locationLabel,
  parseRequestSlug,
  requestSlugFor,
  postedLabel,
  requestTitle,
  STATUS_LABEL,
  type AskedServiceModel,
} from "@/lib/models/askedService";
import { safeImageUrl } from "@/lib/safe";
import { BumpRequestViews } from "@/components/BumpRequestViews";

export const revalidate = 900;

type Params = { params: Promise<{ slug: string }> };

/**
 * Memoised for the request.
 *
 * `generateMetadata` and the page component both need this, and Next dedupes
 * `fetch` but not Firestore Admin SDK calls — so without `cache()` every render
 * of this route pays for the read twice. React's cache is per-request, so two
 * visitors still get their own read.
 */
const load = cache(async (slug: string): Promise<AskedServiceModel | null> => {
  const date = parseRequestSlug(slug);
  if (!date) return null;
  return getRequestByDate(date);
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const request = await load(slug);
  if (!request) return { title: "طلب غير موجود", robots: { index: false } };

  const title = requestTitle(request);
  // A city-less request gets a title and description that simply omit the city,
  // rather than the placeholder [locationLabel] renders on the page: "طلب —
  // مدينة غير محددة" is a worse search result than the title on its own.
  const city = request.location.trim();
  return {
    title: city ? `${title} — ${city}` : title,
    description:
      request.serviceDetails.slice(0, 155) ||
      (city
        ? `مشروع في ${city} يبحث صاحبه عن مقاول لتنفيذه.`
        : "مشروع يبحث صاحبه عن مقاول لتنفيذه."),
    // Built through `requestSlugFor`, exactly as `sitemap.ts` builds it. Taken
    // from the raw route param instead, the two spellings of the same URL drift
    // — the sitemap escaped the colons and this did not — and a canonical that
    // does not match the URL in the sitemap is a canonical nobody asked for.
    alternates: { canonical: `/requests/${requestSlugFor(request.date)}` },
    // A closed project is a page nobody can act on. It stays reachable, because
    // a link to it should not rot, but it does not belong in an index of live
    // work.
    robots: request.status === "open" ? undefined : { index: false },
  };
}

export default async function RequestPage({ params }: Params) {
  const { slug } = await params;
  const request = await load(slug);
  if (!request) notFound();

  const budget = budgetLabel(request);
  const posted = postedLabel(request);
  const open = request.status === "open";

  // No structured data here on purpose. The nearest schema.org type is
  // `JobPosting`, which means employment — a salary, an employer, a hiring
  // organisation. Marking a request for building work as one would put this
  // site into Google's job listings with fabricated employment terms, which is
  // both a rich-results violation and a lie about what the page is.

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-6">
      <BumpRequestViews customerPhone={request.customerPhone} date={request.date} />
      <nav className="text-sm text-ink-muted">
        <Link href="/requests" className="text-accent">
          طلبات المشاريع
        </Link>
      </nav>

      <div className="card rise-in mt-3 p-5">
        <div className="flex items-start gap-2">
          <h1 className="min-w-0 flex-1 text-xl font-bold leading-snug">
            {requestTitle(request)}
          </h1>
          {request.isUrgent && (
            <span className="shrink-0 rounded-pill bg-accent px-2.5 py-1 text-xs font-medium text-white">
              عاجل
            </span>
          )}
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <Fact label="المدينة" value={locationLabel(request)} />
          {posted && <Fact label="نُشر" value={posted} />}
          {budget && <Fact label="الميزانية" value={budget} accent />}
          <Fact label="الحالة" value={STATUS_LABEL[request.status]} />
          {request.views > 0 && (
            <Fact label="المشاهدات" value={`${request.views}`} />
          )}
          {request.applicationsCount > 0 && (
            <Fact label="العروض المقدمة" value={`${request.applicationsCount}`} />
          )}
        </dl>

        {request.services.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-2">
            {request.services.map((s) => (
              <li key={s}>
                <Link
                  href={`/contractors?service=${encodeURIComponent(s)}`}
                  className="inline-block rounded-pill bg-tint px-3 py-1 text-xs text-accent"
                >
                  {s}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      {request.serviceDetails && (
        <section
          className="card rise-in mt-4 p-5"
          style={{ "--i": 1 } as React.CSSProperties}
        >
          <h2 className="mb-2 font-semibold">تفاصيل المشروع</h2>
          <p className="whitespace-pre-line leading-relaxed text-ink-muted">
            {request.serviceDetails}
          </p>
        </section>
      )}

      <Gallery
        title="صور الموقع"
        images={request.images}
        alt="صورة من موقع المشروع"
        index={2}
      />
      <Gallery
        title="صور للتصميم المطلوب"
        images={request.inspirationImages}
        alt="صورة مرجعية للتصميم المطلوب"
        index={3}
      />

      {request.locationUrl && (
        <p className="mt-4 text-center text-sm">
          <a
            href={request.locationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent"
          >
            موقع المشروع على الخريطة
          </a>
        </p>
      )}

      {/*
        The customer's phone number is deliberately not on this page.

        It is on the document, and the app shows it to contractors who have
        signed in — but this page is public and indexed, and publishing a
        private individual's mobile number on it hands every scraper in the
        world a list of people who just announced they are about to spend money.
        Offers go through the app, where the contractor is an identified
        account and the customer can turn the request off.
      */}
      <section
        className="card rise-in mt-6 bg-tint/40 p-5 text-center"
        style={{ "--i": 4 } as React.CSSProperties}
      >
        {open ? (
          <>
            <h2 className="font-bold">هل تنفّذ هذا النوع من الأعمال؟</h2>
            <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-ink-muted">
              قدّم عرض سعرك من داخل تطبيق مقاولون، ويصل صاحب المشروع مباشرة.
            </p>
            <Link
              href="/contractors"
              className="mt-4 inline-block rounded-card bg-accent px-6 py-2.5 font-semibold text-white"
            >
              تصفح المقاولين
            </Link>
          </>
        ) : (
          <>
            <h2 className="font-bold">هذا الطلب لم يعد يستقبل عروضاً</h2>
            <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-ink-muted">
              يمكنك تصفح الطلبات المفتوحة، أو نشر طلبك أنت.
            </p>
            <Link
              href="/requests"
              className="mt-4 inline-block rounded-card bg-accent px-6 py-2.5 font-semibold text-white"
            >
              الطلبات المفتوحة
            </Link>
          </>
        )}
      </section>
    </main>
  );
}

function Fact({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div>
      <dt className="text-xs text-ink-faint">{label}</dt>
      <dd className={`mt-0.5 font-medium ${accent ? "text-accent" : "text-ink"}`}>
        {value}
      </dd>
    </div>
  );
}

function Gallery({
  title,
  images,
  alt,
  index,
}: {
  title: string;
  images: string[];
  alt: string;
  index: number;
}) {
  if (images.length === 0) return null;
  return (
    <section
      className="rise-in mt-4"
      style={{ "--i": index } as React.CSSProperties}
    >
      <h2 className="mb-2 font-semibold">{title}</h2>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {images.map((src, i) => (
          <li key={`${src}:${i}`}>
            <Image
              src={safeImageUrl(src)}
              alt={alt}
              width={400}
              height={300}
              className="aspect-[4/3] w-full rounded-xl bg-tint object-cover"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
