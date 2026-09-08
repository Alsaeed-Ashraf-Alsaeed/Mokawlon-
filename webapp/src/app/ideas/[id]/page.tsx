// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound } from "next/navigation";
import { galleryPhotos, contractorPhotos } from "@/lib/data/ideas";
import { cachedListing } from "@/lib/data/cached";
import { photoUrlFromId, type IdeaPhoto } from "@/lib/models/idea";
import { IdeaTile } from "@/components/IdeaTile";
import { Container } from "@/components/layout/Container";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { Section } from "@/components/layout/Section";
import { VerifiedBadge } from "@/components/ContractorCard";
import { jsonLdScript, safeImageUrl } from "@/lib/safe";
import { ogImages } from "@/lib/og";
import { SaveToIdeabook } from "@/components/SaveToIdeabook";
import { ModerationMenu } from "@/components/ModerationMenu";

export const revalidate = 3600;

type Params = { params: Promise<{ id: string }> };

/**
 * A photo has no document, so it is found by sweeping the gallery for the URL
 * its id encodes. Bounded by `galleryPhotos`' own scan limit — a photo outside
 * that window is reachable from its contractor's profile instead of getting a
 * page that would need an unbounded search to render.
 *
 * **Cached twice, and neither is optional.** The sweep is a 900-document
 * query, and `generateMetadata` and the page component both call it — React's
 * per-request `cache` halves that. But the page-level `revalidate` caches the
 * *page*, not the sweep, so every one of the ~400 idea pages paid its own
 * 900 reads on regeneration — 360,000 reads an hour under a crawl. The
 * `unstable_cache` layer below is shared across all of them: one sweep per
 * hour, whichever page triggers it. The way out of the sweep altogether is an
 * index of photos rather than a scan of their owners.
 */
const sharedGallery = cachedListing<{ limit: number; scan: number }, IdeaPhoto[]>(
  "galleryPhotos",
  (o) => galleryPhotos(o.limit, o.scan),
  3600,
);

/**
 * The photo a route segment names.
 *
 * **`params.id` arrives already decoded.** Next decodes a dynamic segment
 * before handing it over, so the value here IS `photoIdFor`'s input — the image
 * URL — and decoding it a second time corrupts it. Firebase Storage URLs carry
 * the object path percent-encoded (`/o/images%2Ffoo.jpg`), which `photoIdFor`
 * escapes again to `%252F`; one decode restores `%2F`, and a second turns it
 * into a literal `/`. That URL matches no photo, so EVERY idea page 404'd —
 * the whole gallery's detail view — while the sibling routes were fine,
 * because a date or a phone has no `%` left to mangle.
 *
 * Both spellings are accepted rather than asserting which one arrives: a link
 * built by hand, or a client that did not encode, should still resolve.
 */
const findPhoto = cache(async (id: string) => {
  const candidates = new Set([id, photoUrlFromId(id)]);
  const photos = await sharedGallery({ limit: 400, scan: 900 });
  return photos.find((p) => candidates.has(p.imageUrl)) ?? null;
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const photo = await findPhoto((await params).id);
  if (!photo) return { title: "صورة غير موجودة", robots: { index: false } };
  const who = photo.contractorName || "مقاول";
  return {
    title: photo.title || `عمل من تنفيذ ${who}`,
    description:
      photo.note?.slice(0, 155) ||
      `${photo.title || "عمل"} من تنفيذ ${who}${photo.contractorLocation ? ` في ${photo.contractorLocation}` : ""}.`,
    alternates: { canonical: `/ideas/${photo.id}` },
    openGraph: { images: ogImages(photo.imageUrl ? safeImageUrl(photo.imageUrl) : null) },
  };
}

export default async function IdeaPhotoPage({ params }: Params) {
  const photo = await findPhoto((await params).id);
  if (!photo) notFound();

  const more = (await contractorPhotos(photo.contractorPhone))
    .filter((p) => p.id !== photo.id)
    .slice(0, 8);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ImageObject",
    contentUrl: photo.imageUrl,
    name: photo.title || undefined,
    description: photo.note || undefined,
    creator: photo.contractorName
      ? { "@type": "Organization", name: photo.contractorName }
      : undefined,
  };

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />

      <Container className="pt-7">
        <Breadcrumbs
          items={[
            { label: "الرئيسية", href: "/" },
            { label: "أفكار وأعمال", href: "/ideas" },
            { label: photo.title || photo.contractorName || "صورة عمل" },
          ]}
        />

        {/* The photograph is the page. It leads at the full measure, and
            everything about it — who made it, in which trade, where — sits
            beside it on a wide viewport rather than stacked underneath, which
            is where the phone had to put it. */}
        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <Image
            src={safeImageUrl(photo.imageUrl)}
            alt={photo.title || "صورة عمل"}
            width={1400}
            height={1050}
            className="w-full rounded-panel bg-tint object-cover shadow-lift"
            priority
          />

          <div className="lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">
            {photo.title && (
              <h1 className="text-balance text-h2 font-extrabold">{photo.title}</h1>
            )}
            {photo.note && (
              <p className="mt-4 whitespace-pre-line leading-relaxed text-ink-muted">
                {photo.note}
              </p>
            )}

            <Link
              href={`/contractor/${encodeURIComponent(photo.contractorPhone)}`}
              spinner={false}
              className="panel lift mt-7 flex items-center gap-4 p-4"
            >
              <Image
                src={safeImageUrl(photo.contractorImageUrl)}
                alt=""
                width={64}
                height={64}
                className="size-14 shrink-0 rounded-2xl bg-tint object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-ink-faint">نفّذها</p>
                <p className="mt-0.5 flex items-center gap-1.5 truncate font-bold">
                  {photo.contractorName || photo.contractorPhone}
                  {photo.contractorVerified && <VerifiedBadge />}
                </p>
                {photo.contractorLocation && (
                  <p className="truncate text-sm text-ink-muted">
                    {photo.contractorLocation}
                  </p>
                )}
              </div>
              <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-accent">
                <path d="M15 6l-6 6 6 6" />
              </svg>
            </Link>

            {photo.trades.length > 0 && (
              <ul className="mt-5 flex flex-wrap gap-2">
                {photo.trades.map((t) => (
                  <li key={t}>
                    <Link
                      href={`/trades/${encodeURIComponent(t)}`}
                      spinner={false}
                      className="lift inline-block rounded-full border border-card-edge bg-card px-3.5 py-1.5 text-sm font-medium text-accent shadow-soft"
                    >
                      {t}
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            <Link
              href={`/request-quote${photo.trades[0] ? `?service=${encodeURIComponent(photo.trades[0])}` : ""}`}
              className="btn btn-primary mt-7 w-full"
            >
              اطلب عملاً مشابهاً
            </Link>

            {/* Client-gated on the uid cookie, so this page stays a shared
                hourly render and a crawler never loads the Firebase SDK. */}
            <div className="mt-2.5">
              <SaveToIdeabook photo={photo} />
            </div>

            <ModerationMenu
              reportedPhone={photo.contractorPhone}
              kind="ideaPhoto"
              contentId={photo.id}
              contentSummary={photo.title || photo.note.slice(0, 200)}
            />
          </div>
        </div>
      </Container>

      {more.length > 0 && (
        <Section
          tone="ground"
          eyebrow="من نفس المقاول"
          title="أعمال أخرى"
          href={`/contractor/${encodeURIComponent(photo.contractorPhone)}`}
          hrefLabel="زيارة الملف"
        >
          <ul className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
            {more.map((p, i) => (
              <IdeaTile key={p.id} photo={p} index={i} />
            ))}
          </ul>
        </Section>
      )}
    </main>
  );
}
