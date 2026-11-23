// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { notFound, permanentRedirect } from "next/navigation";
import { loadAdPage } from "@/lib/data/adSurfaces";
import type { AdDetailView } from "@/lib/models/adDetail";
import { decodeSegment, jsonLdScript, safeImageUrl } from "@/lib/safe";
import { ogImages } from "@/lib/og";
import { Container } from "@/components/layout/Container";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { AppLink as Link } from "@/components/nav/AppLink";
import { ModerationMenu } from "@/components/ModerationMenu";
import { ReportOrBlock } from "@/components/ReportOrBlock";
import { ModeratorRead, ModeratorTakedown } from "@/components/ModeratorTakedown";
import { HiddenFromOwner } from "@/components/HiddenFromOwner";
import { OwnAdvertBanner, OwnAdvertBannerBox } from "@/components/marketplace/OwnAdvertBanner";
import { AdOwnerDelete } from "@/components/AdOwnerDelete";
import { AdOwnerLineBox, AdViewsFact, LiveAdDelete, LiveAdOwnerLine, LiveAdViews } from "@/components/AdOwnerLine";
import { StartChatApi } from "@/components/chat/StartChatApi";
import { signInFrom } from "@/lib/auth/signInMode";
import { BumpAdvertViews } from "@/components/BumpAdvertViews";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { Morph } from "@/components/motion/Morph";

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
  // Its owner's own page of an advert off the board: theirs alone, never indexed.
  if (ad.ownerLine) return { title: ad.title, robots: { index: false } };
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
      {/* Reads again when the visitor comes back to the tab, as the app's page does (ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />

      <Container className="pb-[var(--section-y)] pt-7">
        <Breadcrumbs
          items={[
            { label: "الرئيسية", href: "/" },
            { label: "إعلان ممول" },
          ]}
        />

        {/* «إعلانك», to its publisher only (sponsored_ad_page.dart's OwnContentBanner.advert(), first on the page), by the same
            read «مراسلة» is hidden by (`/me/ads/{id}`, one read for both). */}
        {signInFrom(process.env) === "api" && ad.advertKey && (
          <OwnAdvertBanner owned={{ adId: ad.advertKey }} className="mt-6" />
        )}
        {/* Its owner's own page of an advert off the board is drawn for them alone (`ownAdDetail`): the server draws the
            same box, asking nothing. */}
        {ad.ownerLine && <OwnAdvertBannerBox className="mt-6" />}

        <div className="mt-7 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          {/* The side card first: below lg the title, the price and «مراسلة» come before every photo, and DOM order is
              reading order; at lg it takes the second column of the first row, beside the gallery, and stays in view. */}
          <div className="rise-in min-w-0 rounded-[var(--radius-hero)] border border-card-edge bg-card p-6 shadow-[var(--shadow-inset-light),var(--shadow-raised)] [--i:1] sm:p-7 lg:col-start-2 lg:row-start-1 lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-deep px-3 py-1 text-xs font-bold text-white shadow-soft">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-tint" />
                ممول
              </span>
              <span className="rounded-full border border-accent/15 bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                {ad.kindLabel}
              </span>
            </div>

            <h1 className="mt-4 text-balance text-h2 font-extrabold">{ad.title}</h1>

            <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-line/60 pb-5">
              {/* «N مشاهدة», to its owner alone, first among the facts (sponsored_ad_page.dart's `_facts`). */}
              {ad.ownerViews !== undefined && <AdViewsFact views={ad.ownerViews} />}
              {signInFrom(process.env) === "api" && ad.advertKey && <LiveAdViews adId={ad.advertKey} />}
              {ad.price && (
                <span className="text-gradient text-3xl font-extrabold">{ad.price}</span>
              )}
              {ad.place && (
                <span className="inline-flex items-center gap-1.5 text-ink-muted">
                  <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-accent">
                    <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
                    <circle cx="12" cy="9.5" r="2.5" />
                  </svg>
                  {ad.place}
                </span>
              )}
            </div>

            {ad.trades.length > 0 && (
              <ul className="stagger-in mt-5 flex flex-wrap gap-2">
                {ad.trades.map((s) => (
                  <li
                    key={s}
                    className="rounded-full border border-card-edge bg-ground px-3.5 py-1.5 text-sm font-medium text-accent shadow-soft"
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
                build. Not to the advert's own publisher (PRE-2): the visitor's browser asks whether it is theirs, by its id. «مراسلة» is a
                buyer's main action, so it does NOT wait for the answer as the takedown does (the app lane, 23 Nov 2026).
                On the new backend only: the page shows a live advert alone, as the app opens one. In its place, to the
                advert's owner alone, the owner's line (the app's `_ownerNote`), on the same answer, in their browser. */}
            {signInFrom(process.env) === "api" && ad.advertKey && (
              <>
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
                <LiveAdOwnerLine adId={ad.advertKey} />
              </>
            )}
            {/* Its owner's own page of an advert off the board says why nobody else sees it (sponsored_ad_page.dart's
                _ownerStatusLine): read by its id, as its owner, with no door on it (`ownAdDetail`). After the trades, as the
                app's `_ownerNote()` comes after `_trades()`: where the live page draws its owner's line, in «مراسلة»'s place. */}
            {ad.ownerLine && <AdOwnerLineBox line={ad.ownerLine} className="mt-8" />}

            {publisher && (
              <Link
                href={publisher.href}
                spinner={false}
                className="lift group mt-6 flex items-center gap-4 rounded-2xl border border-card-edge bg-ground p-4"
              >
                <Image
                  src={safeImageUrl(publisher.imageUrl)}
                  alt=""
                  width={56}
                  height={56}
                  className="size-12 shrink-0 rounded-2xl bg-tint object-cover ring-2 ring-surface shadow-raised"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-ink-faint">الناشر</span>
                  <span className="block truncate font-bold">
                    {publisher.name}
                  </span>
                </span>
                <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-accent transition-transform duration-fast ease-[var(--ease-emphasized)] group-hover:-translate-x-1">
                  <path d="M15 6l-6 6 6 6" />
                </svg>
              </Link>
            )}

            <p className="mt-7 flex items-start gap-2 text-xs leading-relaxed text-ink-faint">
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-px shrink-0">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 11v5M12 8h.01" />
              </svg>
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
            {/* The new backend's «إبلاغ» and «حظر» by the content's id (O1b, M2b): the page names nobody, the server finds whom.
                It waits for the answer too (the app's `!ownHeld && !_own` on the report menu). */}
            {signInFrom(process.env) === "api" && ad.advertKey && (
              <HiddenFromOwner owned={{ adId: ad.advertKey }} waits>
                <ReportOrBlock subject={{ content: { kind: "sponsoredAd", id: ad.advertKey } }} />
              </HiddenFromOwner>
            )}
            {/* «حذف», to its owner alone (sponsored_ad_page.dart's `_canDelete`), where the report is for everyone else: by the
                shared read on a live page, from the page's own read on the owner's page off the board. */}
            {signInFrom(process.env) === "api" && ad.advertKey && <LiveAdDelete adId={ad.advertKey} />}
            {ad.ownerAdId && <AdOwnerDelete adId={ad.ownerAdId} />}
            {/* G3: a listed moderator's «إخفاء المحتوى» — the review's rejection, the record kept (owner, 6 Nov). Never on his OWN
                advert, where it would hide his own item from himself and its publisher has «حذف» beside it (the app's
                `!ownHeld && !_own`; the owner, 23 Nov 2026, pathwalk item 19): drawn once the owner-only read has said it is
                not his, or has been silent for 3 s. */}
            {signInFrom(process.env) === "api" && ad.advertKey && (
              <ModeratorRead>
                <HiddenFromOwner owned={{ adId: ad.advertKey }} waits>
                  <ModeratorTakedown kind="ad" id={ad.advertKey} />
                </HiddenFromOwner>
              </ModeratorRead>
            )}
          </div>
          <div className="min-w-0 lg:col-start-1 lg:row-start-1">
            {ad.images.length > 0 ? (
              <ul className="grid grid-cols-2 gap-3">
                {ad.images.map((src, i) => {
                  const photo = (
                    <Image
                      src={safeImageUrl(src)}
                      alt=""
                      width={1200}
                      height={900}
                      className={`w-full object-cover ${i === 0 ? "" : "aspect-[4/3]"}`}
                      priority={i === 0}
                    />
                  );
                  return (
                    <li key={src} className={`rise-in overflow-hidden bg-tint ${i === 0 ? "col-span-2 rounded-[var(--radius-hero)] shadow-overlay" : "rounded-2xl shadow-[var(--shadow-inset-light),var(--shadow-soft)]"}`} style={{ "--i": i } as React.CSSProperties}>
                      {/* The first photo is where the advert's card lands from the home's strip or «إعلاناتي» (`Morph`, by
                          the address both draw: the card's href is this page's canonical path). */}
                      {i === 0 ? <Morph of={ad.canonicalPath}>{photo}</Morph> : photo}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div
                aria-hidden="true"
                className="mesh grain relative grid aspect-[16/9] w-full place-items-center overflow-hidden rounded-[var(--radius-hero)] border border-card-edge text-accent/45 shadow-soft"
              >
                <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" className="animate-float-y">
                  <path d="M3 11l18-5v12L3 14v-3z" />
                  <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
                </svg>
              </div>
            )}

            {ad.details && (
              <section className="in-view mt-9 rounded-[var(--radius-panel)] border border-card-edge bg-card p-6 shadow-[var(--shadow-inset-light),var(--shadow-soft)] sm:p-7">
                <h2 className="text-h3 font-bold">تفاصيل الإعلان</h2>
                <p className="mt-4 whitespace-pre-line border-t border-line/60 pt-5 text-lede leading-relaxed text-ink-muted">
                  {ad.details}
                </p>
              </section>
            )}
          </div>
        </div>
      </Container>
    </main>
  );
}
