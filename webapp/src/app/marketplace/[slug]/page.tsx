// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound } from "next/navigation";
import { ModerationMenu } from "@/components/ModerationMenu";
import { SaveToggle } from "@/components/SaveToggle";
import { ownedItemId } from "@/lib/models/saved";
import { getGood } from "@/lib/data/goods";
import { getContractor } from "@/lib/data/contractors";
import { goodPriceLabel, numericPrice, parseGoodSlug } from "@/lib/models/good";
import { jsonLdScript, safeImageUrl } from "@/lib/safe";
import { Container } from "@/components/layout/Container";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { CtaBand } from "@/components/layout/CtaBand";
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
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />

      <Container className="pb-[var(--section-y)] pt-7">
        <Breadcrumbs
          items={[
            { label: "الرئيسية", href: "/" },
            { label: "سوق المواد", href: "/marketplace" },
            ...(good.location
              ? [
                  {
                    label: good.location,
                    href: `/marketplace?city=${encodeURIComponent(good.location)}`,
                  },
                ]
              : []),
            { label: good.name || "عرض" },
          ]}
        />

        <div className="mt-7 grid gap-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Image
            src={safeImageUrl(good.imagesUrl)}
            alt={good.name ? `صورة ${good.name}` : "صورة العرض"}
            width={1200}
            height={900}
            className="aspect-[4/3] w-full rounded-panel bg-tint object-cover shadow-lift"
            priority
          />

          <div className="lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">
            <div className="flex flex-wrap items-center gap-2">
              {good.wasLargeEquipment && (
                <span className="rounded-full bg-accent px-3 py-1 text-xs font-bold text-white">
                  معدات ثقيلة
                </span>
              )}
              {!good.isAvailable && (
                <span className="rounded-full bg-black/5 px-3 py-1 text-xs font-semibold text-ink-faint">
                  غير متاح
                </span>
              )}
              {good.location && (
                <span className="text-sm text-ink-faint">{good.location}</span>
              )}
            </div>

            <h1 className="mt-4 text-balance text-h2 font-extrabold">
              {good.name || "بدون اسم"}
            </h1>

            {good.price && (
              <p
                className={`mt-4 ${
                  price !== null
                    ? "text-3xl font-extrabold text-accent"
                    : "text-lede text-ink-muted"
                }`}
              >
                {goodPriceLabel(good)}
              </p>
            )}

            {good.comment && (
              <div className="mt-7 border-t border-line/60 pt-6">
                <h2 className="text-h3 font-bold">التفاصيل</h2>
                <p className="mt-3 whitespace-pre-line leading-relaxed text-ink-muted">
                  {good.comment}
                </p>
              </div>
            )}

            {good.phone && (
              <div className="mt-8 space-y-2.5">
                <a
                  href={`https://wa.me/${good.phone.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary w-full"
                >
                  واتساب البائع
                </a>
                <a href={`tel:${good.phone}`} className="btn btn-outline w-full">
                  اتصال بالبائع
                </a>
                {/* Keyed off the payload `phone`, not the parent id — that is
                    what `SaveGoodButton` uses, and a shortlist the two front
                    ends key differently is two shortlists. */}
                <div className="flex gap-2.5">
                  <SaveToggle
                    kind="savedGoods"
                    itemId={ownedItemId(good.phone, good.date)}
                  />
                </div>
              </div>
            )}

            {seller && (
              <Link
                href={`/contractor/${encodeURIComponent(seller.phone)}`}
                spinner={false}
                className="link-rule mt-6 inline-flex text-sm font-semibold text-accent"
              >
                عرض صفحة {seller.name || "البائع"}
              </Link>
            )}

            <p className="mt-8 text-xs leading-relaxed text-ink-faint">
              العرض من نشر البائع وعلى مسؤوليته. تحقّق من المادة والسعر قبل
              الدفع، ولا ترسل أي مبلغ قبل المعاينة.
            </p>

            <ModerationMenu
              reportedPhone={good.sellerPhone}
              kind="good"
              contentId={good.date}
              contentSummary={good.name.slice(0, 200)}
            />
          </div>
        </div>
      </Container>

      <CtaBand
        eyebrow="تبيع مواد أو تؤجّر معدات؟"
        title="اعرضها على من يبحث عنها"
        body="المقاولون يتصفحون السوق يومياً بحثاً عن مواد ومعدات في مدنهم."
        primary={{ href: "/join", label: "أنشئ حساباً" }}
        secondary={{ href: "/marketplace", label: "تصفح السوق" }}
      />
    </main>
  );
}
