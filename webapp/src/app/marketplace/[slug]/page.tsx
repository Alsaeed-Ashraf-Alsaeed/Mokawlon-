import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound } from "next/navigation";
import { getGood } from "@/lib/data/goods";
import { getContractor } from "@/lib/data/contractors";
import { numericPrice, parseGoodSlug } from "@/lib/models/good";
import { jsonLdScript, safeImageUrl } from "@/lib/safe";
import { ogImages } from "@/lib/og";

export const revalidate = 3600;

type Params = { params: Promise<{ slug: string }> };

/**
 * Memoised for the request.
 *
 * `generateMetadata` and the page component both need this, and Next dedupes
 * `fetch` but not Firestore Admin SDK calls — so without `cache()` every render
 * of this route pays for the read twice. React's cache is per-request, so two
 * visitors still get their own read.
 */
const load = cache(async (slug: string) => {
  const key = parseGoodSlug(slug);
  if (!key) return null;
  return getGood(key.sellerPhone, key.date);
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const good = await load(slug);
  if (!good) return { title: "عرض غير موجود", robots: { index: false } };

  const where = good.location ? ` في ${good.location}` : "";
  return {
    title: `${good.name || "عرض"}${where}`,
    description:
      good.comment?.slice(0, 155) ||
      `${good.name || "عرض"}${where} — ${good.price || "السعر عند الطلب"}.`,
    alternates: { canonical: `/marketplace/${slug}` },
    openGraph: {
      title: good.name || "عرض",
      images: ogImages(good.imagesUrl ? safeImageUrl(good.imagesUrl) : null),
    },
  };
}

export default async function GoodPage({ params }: Params) {
  const { slug } = await params;
  const good = await load(slug);
  if (!good) notFound();

  const price = numericPrice(good);
  const seller = await getContractor(good.sellerPhone);

  // `offers` is included only when the price parses to a real figure. Google
  // rejects a Product whose price is "قابل للتفاوض", and a made-up 0 would be
  // worse than no offer at all.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: good.name || undefined,
    description: good.comment || undefined,
    image: good.imagesUrl || undefined,
    ...(price !== null
      ? {
          offers: {
            "@type": "Offer",
            price,
            priceCurrency: "SAR",
            availability: good.isAvailable
              ? "https://schema.org/InStock"
              : "https://schema.org/OutOfStock",
          },
        }
      : {}),
  };

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />

      <div className="card rise-in overflow-hidden">
        <Image
          src={safeImageUrl(good.imagesUrl)}
          alt={good.name ? `صورة ${good.name}` : "صورة العرض"}
          width={800}
          height={600}
          className="aspect-[4/3] w-full bg-tint object-cover"
          priority
        />
        <div className="p-4">
          <h1 className="text-xl font-bold">{good.name || "بدون اسم"}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            {good.price && (
              <span className={price !== null ? "font-semibold text-accent" : "text-ink-muted"}>
                {good.price}
              </span>
            )}
            {good.location && <span className="text-ink-muted">· {good.location}</span>}
            {good.wasLargeEquipment && (
              <span className="rounded-pill bg-tint px-2 py-0.5 text-xs text-accent">
                معدات ثقيلة
              </span>
            )}
            {!good.isAvailable && (
              <span className="rounded-pill bg-black/5 px-2 py-0.5 text-xs text-ink-faint">
                غير متاح
              </span>
            )}
          </div>
        </div>
      </div>

      {good.comment && (
        <section className="card rise-in mt-4 p-4" style={{ "--i": 1 } as React.CSSProperties}>
          <h2 className="mb-2 font-semibold">التفاصيل</h2>
          <p className="whitespace-pre-line leading-relaxed text-ink-muted">{good.comment}</p>
        </section>
      )}

      {good.phone && (
        <div className="rise-in mt-4 flex gap-2" style={{ "--i": 2 } as React.CSSProperties}>
          <a
            href={`tel:${good.phone}`}
            className="flex-1 rounded-card bg-accent px-4 py-3 text-center font-semibold text-white transition-opacity duration-fast hover:opacity-90"
          >
            اتصال بالبائع
          </a>
          <a
            href={`https://wa.me/${good.phone.replace(/\D/g, "")}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 rounded-card border border-accent px-4 py-3 text-center font-semibold text-accent transition-colors duration-fast hover:bg-tint"
          >
            واتساب
          </a>
        </div>
      )}

      {seller && (
        <p className="mt-4 text-center text-sm">
          <Link
            href={`/contractor/${encodeURIComponent(seller.phone)}`}
            className="text-accent"
          >
            عرض صفحة {seller.name || "البائع"}
          </Link>
        </p>
      )}
    </main>
  );
}
