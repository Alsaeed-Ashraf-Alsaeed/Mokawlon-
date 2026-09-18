// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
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
import { Container } from "@/components/layout/Container";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { AppLink as Link } from "@/components/nav/AppLink";
import { ModerationMenu } from "@/components/ModerationMenu";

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
    // Vetted, for the reason spelled out in `contractor/[address]/page.tsx`:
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
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />

      <Container className="pb-[var(--section-y)] pt-7">
        <Breadcrumbs
          items={[
            { label: "الرئيسية", href: "/" },
            { label: "إعلان ممول" },
          ]}
        />

        <div className="mt-7 grid gap-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            {ad.images.length > 0 ? (
              <ul className="grid gap-3">
                {ad.images.map((src, i) => (
                  <li key={src} className="rise-in" style={{ "--i": i } as React.CSSProperties}>
                    <Image
                      src={safeImageUrl(src)}
                      alt=""
                      width={1200}
                      height={900}
                      className="w-full rounded-panel bg-tint object-cover shadow-soft"
                      priority={i === 0}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <div
                aria-hidden="true"
                className="grid aspect-[16/9] w-full place-items-center rounded-panel bg-[radial-gradient(80%_120%_at_50%_0%,var(--color-tint),transparent)] text-accent/40"
              >
                <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 11l18-5v12L3 14v-3z" />
                  <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
                </svg>
              </div>
            )}

            {ad.details && (
              <section className="in-view mt-9">
                <h2 className="text-h3 font-bold">تفاصيل الإعلان</h2>
                <p className="mt-4 whitespace-pre-line border-t border-line/60 pt-5 text-lede leading-relaxed text-ink-muted">
                  {ad.details}
                </p>
              </section>
            )}
          </div>

          <div className="lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-black/70 px-3 py-1 text-xs font-bold text-white">
                ممول
              </span>
              <span className="rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                {AD_KIND_LABEL[ad.kind]}
              </span>
              {agoLabel(parseStamp(ad.date)) && (
                <span className="text-xs text-ink-faint">{agoLabel(parseStamp(ad.date))}</span>
              )}
            </div>

            <h1 className="mt-4 text-balance text-h2 font-extrabold">{ad.title}</h1>

            <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              {ad.price && (
                <span className="text-3xl font-extrabold text-accent">{ad.price}</span>
              )}
              {ad.location && <span className="text-ink-muted">{ad.location}</span>}
            </div>

            {ad.services.length > 0 && (
              <ul className="mt-5 flex flex-wrap gap-2">
                {ad.services.map((s) => (
                  <li
                    key={s}
                    className="rounded-full bg-accent-soft px-3.5 py-1.5 text-sm font-medium text-accent"
                  >
                    {s}
                  </li>
                ))}
              </ul>
            )}

            {ad.contactPhone && (
              <div className="mt-8 space-y-2.5">
                <a
                  href={`https://wa.me/${ad.contactPhone.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary w-full"
                >
                  واتساب المعلن
                </a>
                <a href={`tel:${ad.contactPhone}`} className="btn btn-outline w-full">
                  اتصال
                </a>
              </div>
            )}

            {publisher && (
              <Link
                href={`/contractor/${encodeURIComponent(publisher.phone)}`}
                spinner={false}
                className="panel lift mt-6 flex items-center gap-4 p-4"
              >
                <Image
                  src={safeImageUrl(publisher.imageUrl)}
                  alt=""
                  width={56}
                  height={56}
                  className="size-12 shrink-0 rounded-2xl bg-tint object-cover"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-ink-faint">الناشر</span>
                  <span className="block truncate font-bold">
                    {publisher.name || ad.publisherName || publisher.phone}
                  </span>
                </span>
                <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-accent">
                  <path d="M15 6l-6 6 6 6" />
                </svg>
              </Link>
            )}

            <p className="mt-8 text-xs leading-relaxed text-ink-faint">
              إعلان ممول — المحتوى من مسؤولية المعلن.
            </p>

            {ad.publisherPhone && (
              <ModerationMenu
                reportedPhone={ad.publisherPhone}
                kind="sponsoredAd"
                contentId={ad.id}
                contentSummary={ad.title.slice(0, 200)}
              />
            )}
          </div>
        </div>
      </Container>
    </main>
  );
}
