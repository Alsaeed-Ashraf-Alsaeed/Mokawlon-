// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { notFound, permanentRedirect } from "next/navigation";
import { loadAdPage } from "@/lib/data/adSurfaces";
import type { AdDetailView } from "@/lib/models/adDetail";
import { agoLabel } from "@/lib/models/time";
import { decodeSegment, jsonLdScript, safeImageUrl } from "@/lib/safe";
import { ogImages } from "@/lib/og";
import { Container } from "@/components/layout/Container";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { AppLink as Link } from "@/components/nav/AppLink";
import { ModerationMenu } from "@/components/ModerationMenu";
import { ReportOrBlock } from "@/components/ReportOrBlock";
import { ModeratorTakedown } from "@/components/ModeratorTakedown";
import { HiddenFromOwner } from "@/components/HiddenFromOwner";
import { StartChatApi } from "@/components/chat/StartChatApi";
import { signInFrom } from "@/lib/auth/signInMode";
import { BumpAdvertViews } from "@/components/BumpAdvertViews";

export const revalidate = 900;

type Params = { params: Promise<{ id: string }> };

/**
 * Memoised for the request.
 *
 * `generateMetadata` and the page component both need this, and Next dedupes
 * `fetch` but not database calls — so without `cache()` every render of this
 * route pays for the read twice. React's cache is per-request, so two visitors
 * still get their own read.
 *
 * It reads an `AdDetailView`, from whichever database public pages read (9b). On
 * Postgres the address is the slug, and every other address — the uuid, the old
 * Firestore id — is a permanent redirect to it. THE REDIRECT IS THE PAGE'S OWN:
 * this route has no `loading.tsx`, so `permanentRedirect` answers a real 308, and
 * the body check asserts the 308 for the old address. Add a `loading.tsx` and it
 * becomes a 200 in the stream, as 5g and 7d found, and that check fails.
 */
const load = cache((id: string) => loadAdPage(decodeSegment(id)));

/** The page's view, or the redirect or 404 its address calls for. */
async function viewFor(id: string): Promise<AdDetailView> {
  const page = await load(id);
  if (page.kind === "redirect") permanentRedirect(page.to);
  if (page.kind === "missing") notFound();
  return page.view;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const page = await load((await params).id);
  // A pending, rejected or expired ad must never be indexed — approval is the
  // whole point of the collection.
  if (page.kind !== "page") return { title: "إعلان غير متاح", robots: { index: false } };
  const ad = page.view;
  return {
    title: ad.title,
    description: ad.details.slice(0, 155) || ad.title,
    alternates: { canonical: ad.canonicalPath },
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
  const ad = await viewFor((await params).id);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Offer",
    name: ad.title,
    description: ad.details || undefined,
    areaServed: ad.place ?? undefined,
    image: ad.images[0] ? safeImageUrl(ad.images[0]) : undefined,
  };

  // Firestore only (the live page); on Postgres there is no publisher card (`adDetail.ts`).
  const publisher = ad.publisher;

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
                {ad.kindLabel}
              </span>
              {agoLabel(ad.postedAt) && (
                <span className="text-xs text-ink-faint">{agoLabel(ad.postedAt)}</span>
              )}
            </div>

            <h1 className="mt-4 text-balance text-h2 font-extrabold">{ad.title}</h1>

            <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              {ad.price && (
                <span className="text-3xl font-extrabold text-accent">{ad.price}</span>
              )}
              {ad.place && <span className="text-ink-muted">{ad.place}</span>}
            </div>

            {ad.trades.length > 0 && (
              <ul className="mt-5 flex flex-wrap gap-2">
                {ad.trades.map((s) => (
                  <li
                    key={s}
                    className="rounded-full bg-accent-soft px-3.5 py-1.5 text-sm font-medium text-accent"
                  >
                    {s}
                  </li>
                ))}
              </ul>
            )}

            {/* This open, counted on the new backend (I7; rev11's FEATURE REVIEW 27, F-1). */}
            {signInFrom(process.env) === "api" && ad.advertKey && <BumpAdvertViews kind="ad" id={ad.advertKey} />}
            {/* «مراسلة», the one door to the advertiser, as the app's (sponsored_ad_page.dart, `_contactBar`): the
                conversation by the advert — the server finds its publisher (J2, `sponsoredAdId`) — about its title. No call
                and no WhatsApp: contact is through the app only (the owner, 10 Nov 2026), so no number is drawn on either
                build. Not to the advert's own publisher (PRE-2): the visitor's browser asks whether it is theirs, by its id.
                On the new backend only: the page shows a live advert alone, as the app opens one. */}
            {signInFrom(process.env) === "api" && ad.advertKey && (
              <HiddenFromOwner owned={{ adId: ad.advertKey }}>
                <div className="mt-8">
                  <StartChatApi
                    to={{ sponsoredAdId: ad.advertKey }}
                    projectSummary={ad.title}
                    back={ad.canonicalPath}
                    className="btn btn-primary w-full"
                  >
                    مراسلة
                  </StartChatApi>
                </div>
              </HiddenFromOwner>
            )}

            {publisher && (
              <Link
                href={publisher.href}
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
                    {publisher.name}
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

            {ad.reportKey && (
              <ModerationMenu
                reportedPhone={ad.reportKey.publisherPhone}
                kind="sponsoredAd"
                contentId={ad.reportKey.adId}
                contentSummary={ad.title.slice(0, 200)}
              />
            )}
            {/* The new backend's «إبلاغ» and «حظر» by the content's id (O1b, M2b): the page names nobody, the server finds whom. */}
            {signInFrom(process.env) === "api" && ad.advertKey && (
              <HiddenFromOwner owned={{ adId: ad.advertKey }}>
                <ReportOrBlock subject={{ content: { kind: "sponsoredAd", id: ad.advertKey } }} />
              </HiddenFromOwner>
            )}
            {/* G3: a listed moderator's «إخفاء المحتوى» — the review's rejection, the record kept (owner, 6 Nov). */}
            {signInFrom(process.env) === "api" && ad.advertKey && <ModeratorTakedown kind="ad" id={ad.advertKey} />}
          </div>
        </div>
      </Container>
    </main>
  );
}
