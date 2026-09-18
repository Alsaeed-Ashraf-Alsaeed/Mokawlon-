// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getContractor, listReviews } from "@/lib/data/contractors";
import { portfolioOf } from "@/lib/models/project";
import { parseStamp } from "@/lib/models/askedService";
import { agoLabel } from "@/lib/models/time";
import { Reviews } from "@/components/Reviews";
import { ReviewForm } from "@/components/ReviewForm";
import { SaveToggle } from "@/components/SaveToggle";
import { ModerationMenu } from "@/components/ModerationMenu";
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
import { ContactLead } from "@/components/ContactLead";
import { ContractorCard } from "@/components/ContractorCard";
import { cardFromUser } from "@/lib/models/contractorCard";
import { listContractorsCached } from "@/lib/data/contractors";
import { ogImages } from "@/lib/og";
import { AppLink as Link } from "@/components/nav/AppLink";
import { Container } from "@/components/layout/Container";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { Section as SiteSection } from "@/components/layout/Section";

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
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />

      {/* ---------------------------------------------------------------
          PROFILE HEADER

          The page used to open with a white `card` holding a 96px photo and
          the name — the Flutter screen's header widget, ported. On the web
          that is a business's *page*, and a business page opens with a
          masthead: the portrait large, the name at heading scale, and the
          facts that decide whether to call (city, rating, response time,
          verification) all readable before a single scroll.
      --------------------------------------------------------------- */}
      <section className="relative isolate overflow-hidden border-b border-line/60 bg-ground">
        <div aria-hidden="true" className="aurora opacity-70" />
        <div aria-hidden="true" className="grid-lines absolute inset-0 -z-10 opacity-60" />

        <Container className="relative pb-10 pt-8">
          <Breadcrumbs
            items={[
              { label: "الرئيسية", href: "/" },
              { label: "المقاولون", href: "/contractors" },
              ...(worker.location
                ? [
                    {
                      label: worker.location,
                      href: `/contractors/${encodeURIComponent(worker.location)}`,
                    },
                  ]
                : []),
              { label: worker.name || "مقاول" },
            ]}
          />

          <div className="mt-7 flex flex-col gap-7 sm:flex-row sm:items-start">
            <Image
              src={safeImageUrl(worker.imageUrl)}
              alt={worker.name ? `صورة ${worker.name}` : "صورة المقاول"}
              width={160}
              height={160}
              className="size-28 shrink-0 rounded-3xl bg-tint object-cover shadow-lift sm:size-36"
              priority
            />

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-h1 font-extrabold">
                  {worker.name || worker.phone}
                </h1>
                {isVerified(worker.verificationStatus) && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-xs font-bold text-white">
                    <VerifiedBadge />
                    موثّق
                  </span>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-muted">
                {worker.location && (
                  <span className="inline-flex items-center gap-1.5">
                    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="text-accent">
                      <path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z" />
                      <circle cx="12" cy="10" r="2.4" />
                    </svg>
                    {worker.location}
                  </span>
                )}
                {rating ? (
                  <span className="inline-flex items-center gap-2">
                    <Stars value={rating.value} count={rating.count} size={17} />
                    <span className="font-bold text-ink">{rating.value.toFixed(1)}</span>
                  </span>
                ) : (
                  <span className="text-ink-faint">لا توجد تقييمات بعد</span>
                )}
                {response && (
                  <span className={respondsFast(worker) ? "font-semibold text-accent" : undefined}>
                    يرد {response}
                  </span>
                )}
                {joined && <span className="text-ink-faint">انضم {joined}</span>}
              </div>

              {worker.services.length > 0 && (
                <ul className="mt-5 flex flex-wrap gap-2">
                  {worker.services.slice(0, 6).map((s) => (
                    <li key={s}>
                      <Link
                        href={`/trades/${encodeURIComponent(s)}`}
                        spinner={false}
                        className="inline-block rounded-full border border-card-edge bg-card px-3.5 py-1.5 text-sm font-medium text-accent shadow-soft transition-colors duration-fast hover:border-accent/40 hover:bg-accent-soft"
                      >
                        {s}
                      </Link>
                    </li>
                  ))}
                  {worker.services.length > 6 && (
                    <li className="inline-flex items-center px-2 text-sm text-ink-faint">
                      +{worker.services.length - 6}
                    </li>
                  )}
                </ul>
              )}
            </div>
          </div>
        </Container>
      </section>

      {/* ---------------------------------------------------------------
          BODY — content beside a sticky contact rail.

          The stack of `card` sections this replaces put the phone number
          three screens above the reviews that decide whether to use it. On a
          desktop the rail keeps both on screen at once, which is the whole
          reason a profile page is two columns.
      --------------------------------------------------------------- */}
      <Container className="grid gap-10 pb-[var(--section-y)] pt-11 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-8">
          {worker.aboutMe && (
            <Section title="نبذة">
              <p className="whitespace-pre-line text-lede leading-relaxed text-ink-muted">
                {worker.aboutMe}
              </p>
            </Section>
          )}

          {worker.services.length > 0 && (
            <Section title="الخدمات">
              <ul className="flex flex-wrap gap-2">
                {worker.services.map((s) => (
                  <li
                    key={s}
                    className="rounded-full bg-accent-soft px-3.5 py-1.5 text-sm font-medium text-accent"
                  >
                    {s}
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {portfolio.length > 0 && (
            <Section title={`الأعمال السابقة (${portfolio.length})`}>
              {/* A grid, not the phone's horizontal shelf. A shelf exists
                  because a phone has one column and no hover; on a desktop it
                  hides most of the portfolio behind a scroll gesture nobody
                  performs with a mouse. Three up, with the images at a fixed
                  ratio so mixed portrait and landscape photos still align. */}
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                {portfolio.map((w, i) => (
                  <li
                    key={`${w.imageUrl}-${i}`}
                    className="panel lift overflow-hidden"
                  >
                    {w.imageUrl && (
                      /* Storage URLs live outside next/image's remotePatterns —
                         same trade-off as the chat photos. */
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={safeImageUrl(w.imageUrl)}
                        alt={w.name || "عمل سابق"}
                        loading="lazy"
                        className="aspect-[4/3] w-full bg-tint object-cover"
                      />
                    )}
                    <div className="p-4">
                      {w.name && (
                        <p className="truncate text-sm font-bold">{w.name}</p>
                      )}
                      {w.comment && (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                          {w.comment}
                        </p>
                      )}
                      {agoLabel(parseStamp(w.date)) && (
                        <p className="mt-2 text-xs text-ink-faint">
                          {agoLabel(parseStamp(w.date))}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title={`التقييمات${rating ? ` (${rating.count})` : ""}`}>
            {/* Both of these are client-gated on the uid cookie and draw
                nothing for a signed-out visitor, so this page stays a shared
                hourly ISR render and never loads the Firebase SDK for a
                crawler. See `ReviewForm`. */}
            <ReviewForm subjectPhone={worker.phone} subjectName={worker.name} />
            <Reviews
              reviews={reviews}
              subjectPhone={worker.phone}
              subjectName={worker.name}
            />
          </Section>
        </div>

        {/* The contact rail. */}
        <aside className="lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">
          <div className="panel p-6 shadow-lift">
            <dl className="grid grid-cols-3 divide-x divide-x-reverse divide-line/60 text-center">
              <div className="px-1">
                <dd className="text-xl font-extrabold text-accent">
                  {rating ? rating.value.toFixed(1) : "جديد"}
                </dd>
                <dt className="mt-1 text-xs text-ink-faint">التقييم</dt>
              </div>
              <div className="px-1">
                <dd className="text-xl font-extrabold text-accent">
                  {worker.jobsDone.length}
                </dd>
                <dt className="mt-1 text-xs text-ink-faint">أعمال منجزة</dt>
              </div>
              <div className="px-1">
                <dd className="truncate text-xl font-extrabold text-accent">
                  {worker.hourlyRate.trim() || "—"}
                </dd>
                <dt className="mt-1 text-xs text-ink-faint">التسعيرة</dt>
              </div>
            </dl>

            {/* The primary action. A `tel:` link is the one thing a browser
                does better than the app — it works for a visitor who has
                never installed it. */}
            <div className="mt-6 space-y-2.5">
              {/* Both channels inside one `ContactLead`, and nothing else:
                  opening the dialler or WhatsApp tells the contractor a lead
                  came in — once per visit, whichever they tapped — while the
                  chat button below has its own notification
                  (`onChatMessageCreated`) and the save heart is not a contact
                  at all. The links are untouched and are not delayed by it. */}
              <ContactLead
                target={{ kind: "worker", ownerPhone: worker.phone }}
                className="space-y-2.5"
              >
                <a href={`tel:${worker.phone}`} className="btn btn-primary w-full">
                  <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6.3 3.5h3l1.5 4-2 1.4a12.5 12.5 0 0 0 6.3 6.3l1.4-2 4 1.5v3a2 2 0 0 1-2.2 2A17.5 17.5 0 0 1 4.3 5.7a2 2 0 0 1 2-2.2z" />
                  </svg>
                  اتصال
                </a>
                <a
                  href={`https://wa.me/${worker.phone.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-outline w-full"
                >
                  واتساب
                </a>
              </ContactLead>
              <StartChatButton
                otherPhone={worker.phone}
                otherName={worker.name || worker.phone}
                className="btn btn-quiet w-full"
              >
                مراسلة داخل المنصة
              </StartChatButton>
              <div className="flex gap-2.5">
                <SaveToggle kind="saved" itemId={worker.phone} />
                <ShareButton
                  title={worker.name || "مقاول"}
                  className="btn btn-quiet flex-1"
                />
              </div>
            </div>

            <p className="mt-5 border-t border-line/60 pt-4 text-center text-xs text-ink-faint">
              {isVerified(worker.verificationStatus)
                ? "حساب موثّق — تم التحقق من هويته."
                : `حالة التوثيق: ${VERIFICATION_LABEL[worker.verificationStatus]}`}
            </p>
          </div>

          <div className="panel mt-5 bg-accent-soft/60 p-6">
            <h2 className="text-sm font-bold">تبي تقارن قبل ما تقرر؟</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              انشر مشروعك ويصلك عروض أسعار من عدة مقاولين في مدينتك.
            </p>
            <Link
              href={`/request-quote?service=${encodeURIComponent(trade ?? "")}&city=${encodeURIComponent(worker.location ?? "")}`}
              className="btn btn-primary mt-5 w-full"
            >
              اطلب عروض أسعار
            </Link>
          </div>
          <ModerationMenu
            reportedPhone={worker.phone}
            kind="profile"
            contentId={worker.phone}
            contentSummary={worker.name || ""}
          />

        </aside>
      </Container>

      {similar.length > 0 && (
        <SiteSection
          tone="ground"
          eyebrow="بدائل قريبة"
          title="مقاولون مشابهون"
          subtitle={
            trade
              ? `مقاولون آخرون في ${trade}${worker.location ? ` — ${worker.location}` : ""}.`
              : undefined
          }
          href="/contractors"
        >
          <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {similar.map((w, i) => (
              <ContractorCard key={w.phone} worker={cardFromUser(w)} index={i} />
            ))}
          </ul>
        </SiteSection>
      )}
    </main>
  );
}

/** One block of the profile body. A heading and a rule rather than a card:
 *  four stacked white cards on a white page is the phone's arrangement, and it
 *  gave every section the same weight as every other. */
function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="in-view">
      <h2 className="text-h3 font-bold">{title}</h2>
      <div className="mt-4 border-t border-line/60 pt-5">{children}</div>
    </section>
  );
}
