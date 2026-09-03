import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getAd } from "@/lib/data/ads";
import { getContractor } from "@/lib/data/contractors";
import { parseStamp } from "@/lib/models/askedService";
import { agoLabel } from "@/lib/models/time";
import { AD_KIND_LABEL, isLive } from "@/lib/models/sponsoredAd";
import { decodeSegment, jsonLdScript, safeImageUrl } from "@/lib/safe";
import { ogImages } from "@/lib/og";
import { AppLink as Link } from "@/components/nav/AppLink";

export const revalidate = 900;

type Params = { params: Promise<{ id: string }> };

/**
 * Memoised for the request.
 *
 * `generateMetadata` and the page component both need this, and Next dedupes
 * `fetch` but not Firestore Admin SDK calls — so without `cache()` every render
 * of this route pays for the read twice. React's cache is per-request, so two
 * visitors still get their own read.
 */
const load = cache((id: string) => getAd(decodeSegment(id)));

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const ad = await load((await params).id);
  // A pending, rejected or expired ad is readable by id but must never be
  // indexed — approval is the whole point of the collection.
  if (!ad || !isLive(ad)) return { title: "إعلان غير متاح", robots: { index: false } };
  return {
    title: ad.title,
    description: ad.details.slice(0, 155) || ad.title,
    alternates: { canonical: `/ads/${encodeURIComponent(ad.id)}` },
    // Vetted, for the reason spelled out in `contractor/[phone]/page.tsx`:
    // an og:image is fetched by link-preview crawlers, which the CSP does
    // not govern.
    openGraph: {
      title: ad.title,
      images: ogImages(ad.images[0] ? safeImageUrl(ad.images[0]) : null),
    },
  };
}

export default async function AdPage({ params }: Params) {
  const ad = await load((await params).id);
  if (!ad || !isLive(ad)) notFound();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Offer",
    name: ad.title,
    description: ad.details || undefined,
    areaServed: ad.location || undefined,
    image: ad.images[0] ? safeImageUrl(ad.images[0]) : undefined,
  };

  // Null for a customer account: the card links to a contractor profile, and
  // an ad published by a plain customer has no page to send anyone to.
  const publisher = ad.publisherPhone ? await getContractor(ad.publisherPhone) : null;

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />

      <p className="text-xs text-ink-faint">
        {AD_KIND_LABEL[ad.kind]}
        {agoLabel(parseStamp(ad.date)) && <> · {agoLabel(parseStamp(ad.date))}</>}
      </p>
      <h1 className="mt-1 text-2xl font-bold">{ad.title}</h1>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        {ad.price && <span className="font-semibold text-accent">{ad.price}</span>}
        {ad.location && <span className="text-ink-muted">{ad.location}</span>}
      </div>

      {ad.images.length > 0 && (
        <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ad.images.map((src, i) => (
            <li key={src} className="rise-in" style={{ "--i": i } as React.CSSProperties}>
              <Image
                src={safeImageUrl(src)}
                alt=""
                width={600}
                height={450}
                className="aspect-[4/3] w-full rounded-card bg-tint object-cover"
                priority={i === 0}
              />
            </li>
          ))}
        </ul>
      )}

      {ad.details && (
        <section className="card mt-5 p-4">
          <p className="whitespace-pre-line leading-relaxed text-ink-muted">{ad.details}</p>
        </section>
      )}

      {ad.services.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {ad.services.map((s) => (
            <li key={s} className="rounded-pill bg-tint px-3 py-1 text-sm text-accent">
              {s}
            </li>
          ))}
        </ul>
      )}

      {publisher && (
        <Link
          href={`/contractor/${encodeURIComponent(publisher.phone)}`}
          className="card mt-5 flex items-center gap-3 p-3 transition-shadow duration-fast hover:shadow-md"
        >
          <Image
            src={safeImageUrl(publisher.imageUrl)}
            alt=""
            width={44}
            height={44}
            className="size-11 shrink-0 rounded-xl bg-tint object-cover"
          />
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-ink-faint">الناشر</span>
            <span className="block truncate font-semibold">
              {publisher.name || ad.publisherName || publisher.phone}
            </span>
          </span>
          <span className="shrink-0 text-sm text-accent">عرض الصفحة</span>
        </Link>
      )}

      {ad.contactPhone && (
        <div className="mt-6 flex gap-2">
          <a
            href={`tel:${ad.contactPhone}`}
            className="flex-1 rounded-card bg-accent px-4 py-3 text-center font-semibold text-white transition-opacity duration-fast hover:opacity-90"
          >
            اتصال
          </a>
          <a
            href={`https://wa.me/${ad.contactPhone.replace(/\D/g, "")}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 rounded-card border border-accent px-4 py-3 text-center font-semibold text-accent transition-colors duration-fast hover:bg-tint"
          >
            واتساب
          </a>
        </div>
      )}

      <p className="mt-6 text-center text-xs text-ink-faint">
        إعلان ممول — المحتوى من مسؤولية المعلن
      </p>
    </main>
  );
}
