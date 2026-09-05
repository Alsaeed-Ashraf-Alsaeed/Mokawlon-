import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound } from "next/navigation";
import { galleryPhotos, contractorPhotos } from "@/lib/data/ideas";
import { cachedListing } from "@/lib/data/cached";
import { photoUrlFromId, type IdeaPhoto } from "@/lib/models/idea";
import { IdeaTile } from "@/components/IdeaTile";
import { VerifiedBadge } from "@/components/ContractorCard";
import { jsonLdScript, safeImageUrl } from "@/lib/safe";
import { ogImages } from "@/lib/og";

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

const findPhoto = cache(async (id: string) => {
  const url = photoUrlFromId(id);
  const photos = await sharedGallery({ limit: 400, scan: 900 });
  return photos.find((p) => p.imageUrl === url) ?? null;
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
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />

      <nav aria-label="مسار" className="text-sm text-ink-faint">
        <Link href="/ideas" className="hover:text-accent">أفكار</Link>
      </nav>

      <Image
        src={safeImageUrl(photo.imageUrl)}
        alt={photo.title || "صورة عمل"}
        width={1000}
        height={750}
        className="mt-3 w-full rounded-card bg-tint object-cover"
        priority
      />

      {photo.title && <h1 className="mt-4 text-xl font-bold">{photo.title}</h1>}
      {photo.note && (
        <p className="mt-2 whitespace-pre-line leading-relaxed text-ink-muted">{photo.note}</p>
      )}

      <Link
        href={`/contractor/${encodeURIComponent(photo.contractorPhone)}`}
        className="card mt-5 flex items-center gap-3 p-3 transition-shadow duration-fast hover:shadow-md"
      >
        <Image
          src={safeImageUrl(photo.contractorImageUrl)}
          alt=""
          width={48}
          height={48}
          className="size-12 shrink-0 rounded-xl bg-tint object-cover"
        />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate font-semibold">
            {photo.contractorName || photo.contractorPhone}
            {photo.contractorVerified && <VerifiedBadge />}
          </p>
          {photo.contractorLocation && (
            <p className="truncate text-sm text-ink-muted">{photo.contractorLocation}</p>
          )}
        </div>
      </Link>

      {photo.trades.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {photo.trades.map((t) => (
            <li key={t}>
              <Link
                href={`/trades/${encodeURIComponent(t)}`}
                className="inline-block rounded-pill bg-tint px-3 py-1 text-sm text-accent"
              >
                {t}
              </Link>
            </li>
          ))}
        </ul>
      )}

      {more.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-bold">أعمال أخرى لنفس المقاول</h2>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {more.map((p, i) => (
              <IdeaTile key={p.id} photo={p} index={i} />
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
