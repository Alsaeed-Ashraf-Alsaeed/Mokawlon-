import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getContractor, listReviews } from "@/lib/data/contractors";
import { portfolioOf } from "@/lib/models/project";
import { parseStamp } from "@/lib/models/askedService";
import { agoLabel } from "@/lib/models/time";
import { Reviews } from "@/components/Reviews";
import { Stars } from "@/components/Stars";
import { VerifiedBadge } from "@/components/ContractorCard";
import {
  isVerified,
  respondsFast,
  responseLabel,
  earnedRating,
  VERIFICATION_LABEL,
} from "@/lib/models/user";
import { decodeSegment, jsonLdScript, safeImageUrl } from "@/lib/safe";
import { StartChatButton } from "@/components/chat/StartChatButton";
import { ShareButton } from "@/components/ShareButton";
import { ContractorCard } from "@/components/ContractorCard";
import { listContractorsCached } from "@/lib/data/contractors";
import { ogImages } from "@/lib/og";

/**
 * A contractor's public profile — the page this whole rebuild exists for.
 *
 * Server-rendered so that Google sees the contractor's name, city, trades and
 * rating as text. The Flutter app paints the same information to a canvas,
 * where a crawler sees nothing at all.
 *
 * Revalidated rather than rendered per request: a directory that ranks gets
 * crawled continuously, and every uncached render is a billed Firestore read.
 * An hour is well inside how often a profile actually changes.
 */
export const revalidate = 3600;

type Params = { params: Promise<{ phone: string }> };

/**
 * Memoised for the request.
 *
 * `generateMetadata` and the page component both need this, and Next dedupes
 * `fetch` but not Firestore Admin SDK calls — so without `cache()` every render
 * of this route pays for the read twice. React's cache is per-request, so two
 * visitors still get their own read.
 */
const load = cache((phone: string) => getContractor(decodeSegment(phone)));

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { phone } = await params;
  const worker = await load(phone);
  if (!worker) return { title: "مقاول غير موجود", robots: { index: false } };

  const trades = worker.services.slice(0, 3).join("، ");
  const where = worker.location ? ` في ${worker.location}` : "";
  const title = `${worker.name || "مقاول"}${where}`;
  const description =
    worker.aboutMe?.slice(0, 155) ||
    `${worker.name || "مقاول"} — ${trades || "مقاول"}${where}. اطلب عرض سعر عبر مقاولون.`;

  return {
    title,
    description,
    alternates: { canonical: `/contractor/${encodeURIComponent(worker.phone)}` },
    openGraph: {
      title,
      description,
      type: "profile",
      // Through `safeImageUrl` like every <img> already is. The CSP is no
      // backstop here: `img-src` governs the visitor's browser, while an
      // og:image is fetched by whatever renders the link preview — so an
      // unvetted value here picks the host that WhatsApp, X and Slack call
      // every time somebody shares this profile.
      images: ogImages(worker.imageUrl ? safeImageUrl(worker.imageUrl) : null),
    },
  };
}

export default async function ContractorPage({ params }: Params) {
  const { phone } = await params;
  const worker = await load(phone);
  if (!worker) notFound();

  const rating = earnedRating(worker);
  const response = responseLabel(worker);

  /**
   * Structured data, so a search result can carry the rating and the trade
   * rather than just a blue link. `aggregateRating` is omitted entirely when
   * there are no reviews — Google treats a review count of zero as invalid
   * markup and can penalise the page for it.
   */
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: worker.name || undefined,
    telephone: worker.phone,
    image: safeImageUrl(worker.imageUrl),
    description: worker.aboutMe || undefined,
    areaServed: worker.location || undefined,
    address: worker.location
      ? { "@type": "PostalAddress", addressLocality: worker.location, addressCountry: "SA" }
      : undefined,
    knowsAbout: worker.services.length ? worker.services : undefined,
    ...(rating
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: rating.value.toFixed(1),
            reviewCount: rating.count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };

  const portfolio = portfolioOf(worker.projects);
  const reviews = await listReviews(worker.phone);
  const joined = agoLabel(parseStamp(worker.date));

  // Who else does this work here. The first listed trade is the app's notion
  // of the primary one. Excluding the profile's own card can leave the list
  // one short of the query's five; showing four is fine, padding is not.
  let similar: typeof worker[] = [];
  const trade = worker.services[0];
  if (trade) {
    const near = await listContractorsCached({
      service: trade,
      location: worker.location || null,
      byRating: false,
      cursor: null,
      limit: 5,
    });
    similar = near.workers.filter((w) => w.phone !== worker.phone);
    if (similar.length < 2) {
      const anywhere = await listContractorsCached({
        service: trade,
        location: null,
        byRating: false,
        cursor: null,
        limit: 5,
      });
      similar = anywhere.workers.filter((w) => w.phone !== worker.phone);
    }
    similar = similar.slice(0, 4);
  }

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />

      <header className="card rise-in flex gap-4 p-4">
        <Image
          src={safeImageUrl(worker.imageUrl)}
          alt={worker.name ? `صورة ${worker.name}` : "صورة المقاول"}
          width={96}
          height={96}
          className="size-24 shrink-0 rounded-2xl bg-tint object-cover"
          priority
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-xl font-bold">
              {worker.name || worker.phone}
            </h1>
            {isVerified(worker.verificationStatus) && <VerifiedBadge />}
          </div>

          {(worker.location || joined) && (
            <p className="mt-1 text-sm text-ink-muted">
              {worker.location}
              {worker.location && joined && " · "}
              {joined && <span className="text-ink-faint">انضم {joined}</span>}
            </p>
          )}

          {rating ? (
            <div className="mt-2">
              <Stars value={rating.value} count={rating.count} size={18} />
            </div>
          ) : (
            <p className="mt-2 text-sm text-ink-faint">
              لا توجد تقييمات بعد
            </p>
          )}

          {response && (
            <p
              className={`mt-2 text-sm ${
                respondsFast(worker)
                  ? "text-accent"
                  : "text-ink-faint"
              }`}
            >
              يرد {response}
            </p>
          )}
        </div>
      </header>

      {/* The app's stat strip: rating, delivered jobs, and the asking rate.
          `jobsDone` counts completed hires recorded by the hire flow, which is
          a fact about the account rather than a claim typed into it. */}
      <dl
        className="card rise-in mt-3 grid grid-cols-3 divide-x divide-x-reverse divide-line/60 p-0 text-center"
        style={{ "--i": 1 } as React.CSSProperties}
      >
        <div className="px-2 py-3">
          <dt className="text-xs text-ink-faint">التقييم</dt>
          <dd className="mt-1 font-bold text-accent">
            {rating ? rating.value.toFixed(1) : "جديد"}
          </dd>
        </div>
        <div className="px-2 py-3">
          <dt className="text-xs text-ink-faint">أعمال منجزة</dt>
          <dd className="mt-1 font-bold text-accent">{worker.jobsDone.length}</dd>
        </div>
        <div className="px-2 py-3">
          <dt className="text-xs text-ink-faint">التسعيرة</dt>
          <dd className="mt-1 truncate font-bold text-accent">
            {worker.hourlyRate.trim() || "—"}
          </dd>
        </div>
      </dl>

      {/* The primary action. A tel: link is the one thing a browser does better
          than the app — it works for a visitor who has never installed it. */}
      <div
        className="rise-in mt-4 flex gap-2"
        style={{ "--i": 1 } as React.CSSProperties}
      >
        <a
          href={`tel:${worker.phone}`}
          className="flex-1 rounded-card bg-accent px-4 py-3 text-center font-semibold text-white transition-opacity duration-fast hover:opacity-90"
        >
          اتصال
        </a>
        <a
          href={`https://wa.me/${worker.phone.replace(/\D/g, "")}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 rounded-card border border-accent px-4 py-3 text-center font-semibold text-accent transition-colors duration-fast hover:bg-tint"
        >
          واتساب
        </a>
        <ShareButton
          title={worker.name || "مقاول"}
          className="rounded-card border border-line px-4 py-3 font-semibold text-ink-muted transition-colors duration-fast hover:border-accent hover:text-accent"
        />
      </div>

      {/* The site could read and reply to conversations but never start one,
          while /me/chats told the user to do exactly that. */}
      <div className="mt-2">
        <StartChatButton
          otherPhone={worker.phone}
          otherName={worker.name || worker.phone}
          className="w-full rounded-card border border-line px-4 py-3 text-center font-semibold text-ink-muted transition-colors duration-fast hover:border-accent hover:text-accent"
        >
          مراسلة داخل المنصة
        </StartChatButton>
      </div>

      {worker.services.length > 0 && (
        <Section title="الخدمات" index={2}>
          <ul className="flex flex-wrap gap-2">
            {worker.services.map((s) => (
              <li
                key={s}
                className="rounded-pill bg-tint px-3 py-1 text-sm text-accent"
              >
                {s}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {worker.aboutMe && (
        <Section title="نبذة" index={3}>
          <p className="whitespace-pre-line leading-relaxed text-ink-muted">
            {worker.aboutMe}
          </p>
        </Section>
      )}

      {portfolio.length > 0 && (
        <Section title={`الأعمال السابقة (${portfolio.length})`} index={4}>
          {/* A horizontal shelf like the app's, not a grid: rows of mixed
              portrait/landscape photos make a grid ragged, and the shelf keeps
              the page length independent of how prolific the contractor is. */}
          <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1">
            {portfolio.map((w, i) => (
              <li
                key={`${w.imageUrl}-${i}`}
                className="w-40 shrink-0 snap-start overflow-hidden rounded-card border border-line/70 bg-surface"
              >
                {w.imageUrl && (
                  /* Storage URLs live outside next/image's remotePatterns —
                     same trade-off as the chat photos. */
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={safeImageUrl(w.imageUrl)}
                    alt={w.name || "عمل سابق"}
                    loading="lazy"
                    className="h-28 w-full bg-tint object-cover"
                  />
                )}
                <div className="p-2.5">
                  {w.name && (
                    <p className="truncate text-sm font-semibold">{w.name}</p>
                  )}
                  {w.comment && (
                    <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                      {w.comment}
                    </p>
                  )}
                  {agoLabel(parseStamp(w.date)) && (
                    <p className="mt-1 text-xs text-ink-faint">
                      {agoLabel(parseStamp(w.date))}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title={`التقييمات${rating ? ` (${rating.count})` : ""}`} index={5}>
        <Reviews reviews={reviews} />
      </Section>

      {similar.length > 0 && (
        <Section title="مقاولون مشابهون" index={6}>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {similar.map((w, i) => (
              <ContractorCard key={w.phone} worker={w} index={i} />
            ))}
          </ul>
        </Section>
      )}

      {!isVerified(worker.verificationStatus) && (
        <p className="mt-6 text-center text-xs text-ink-faint">
          حالة التوثيق: {VERIFICATION_LABEL[worker.verificationStatus]}
        </p>
      )}
    </main>
  );
}

function Section({
  title,
  index,
  children,
}: {
  title: string;
  index: number;
  children: React.ReactNode;
}) {
  return (
    <section
      className="card rise-in mt-4 p-4"
      style={{ "--i": index } as React.CSSProperties}
    >
      <h2 className="mb-3 font-semibold">{title}</h2>
      {children}
    </section>
  );
}
