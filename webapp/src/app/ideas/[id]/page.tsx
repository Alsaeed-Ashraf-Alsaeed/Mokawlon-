// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound, permanentRedirect } from "next/navigation";
import { loadIdeaPage } from "@/lib/data/ideaSurfaces";
import { IdeaTile } from "@/components/IdeaTile";
import { Container } from "@/components/layout/Container";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { Section } from "@/components/layout/Section";
import { VerifiedBadge } from "@/components/ContractorCard";
import { jsonLdScript, safeImageUrl } from "@/lib/safe";
import { ogImages } from "@/lib/og";
import { SaveToIdeabook } from "@/components/SaveToIdeabook";
import type { PhotoToSave } from "@/components/ideabookSave/saveSheetEngine";
import { signInFrom } from "@/lib/auth/signInMode";
import { ModerationMenu } from "@/components/ModerationMenu";
import { ReportOrBlock } from "@/components/ReportOrBlock";

export const revalidate = 3600;

type Params = { params: Promise<{ id: string }> };

/**
 * The photograph's page, from whichever database public pages read (10), memoised for the
 * request because `generateMetadata` and the page both ask. The Firestore half sweeps the
 * gallery for the URL the segment encodes, behind a shared hourly cache
 * (`ideaSurfaces.ts`); the Postgres half is C8 by id.
 *
 * On Postgres the address is the photograph's id, and the old address (the encoded image
 * URL) is a permanent redirect to it. THE REDIRECT IS THE PAGE'S OWN: this route has no
 * `loading.tsx`, so `permanentRedirect` answers a real 308, and the body check asserts it.
 * Add a `loading.tsx` and it becomes a 200 in the stream, as 5g and 7d found.
 *
 * `params.id` arrives already decoded once by Next, and is not decoded again: see
 * `loadIdeaPage` for the one spelling an old address takes, and why a second decode would
 * corrupt a Firebase Storage URL.
 */
const load = cache((id: string) => loadIdeaPage(id));

async function pageFor(id: string) {
  const page = await load(id);
  if (page.kind === "redirect") permanentRedirect(page.to);
  if (page.kind === "missing") notFound();
  return page;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const page = await load((await params).id);
  if (page.kind !== "page") return { title: "صورة غير موجودة", robots: { index: false } };
  const photo = page.view;
  // The metadata keeps «مقاول» where the tile may fall back further on the live path.
  const who = photo.reportKey && photo.maker.name === photo.reportKey.makerPhone ? "مقاول" : photo.maker.name;
  return {
    title: photo.title || `عمل من تنفيذ ${who}`,
    description:
      photo.note.slice(0, 155) ||
      `${photo.title || "عمل"} من تنفيذ ${who}${photo.maker.place ? ` في ${photo.maker.place}` : ""}.`,
    alternates: { canonical: photo.canonicalPath },
    openGraph: { images: ogImages(photo.imageUrl ? safeImageUrl(photo.imageUrl) : null) },
  };
}

export default async function IdeaPhotoPage({ params }: Params) {
  const { view: photo, more } = await pageFor((await params).id);
  // The sheet saves with the build's sign-in, so it is handed the photo that sign-in saves: N3's item on the new
  // backend (a Postgres page's bookKey), Firestore's whole photo otherwise (a Firestore page's saveKey). A page whose
  // database the build does not save into draws no button.
  const signIn = signInFrom(process.env);
  const toSave: PhotoToSave | null = signIn === "api"
    ? (photo.bookKey ? { from: "api", draft: photo.bookKey } : null)
    : (photo.saveKey ? { from: "firestore", photo: photo.saveKey } : null);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ImageObject",
    contentUrl: photo.imageUrl,
    name: photo.title || undefined,
    description: photo.note || undefined,
    creator: photo.reportKey && photo.maker.name === photo.reportKey.makerPhone
      ? undefined
      : { "@type": "Organization", name: photo.maker.name },
  };

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />

      <Container className="pt-7">
        <Breadcrumbs
          items={[
            { label: "الرئيسية", href: "/" },
            { label: "أفكار وأعمال", href: "/ideas" },
            { label: photo.title || photo.maker.name || "صورة عمل" },
          ]}
        />

        {/* The photograph is the page. It leads at the full measure, and
            everything about it — who made it, in which trade, where — sits
            beside it on a wide viewport rather than stacked underneath, which
            is where the phone had to put it. */}
        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <div>
            {/* The photograph in a frame with the overlay shadow, arriving with the page. The single column on a
                phone is minmax(0, 1fr) (grid-cols-1), so the maker's one-line name truncates inside the card rather
                than widening the column past the gutter. */}
            <div className="rise-in overflow-hidden rounded-[var(--radius-hero)] bg-tint shadow-overlay">
              <Image
                src={safeImageUrl(photo.imageUrl)}
                alt={photo.title || "صورة عمل"}
                width={1400}
                height={1050}
                className="w-full object-cover"
                priority
              />
            </div>
            {/* The project's other pictures, in the order the contractor sent them (PORTFOLIO-GALLERY, 0365): the
                album is the page, so they are drawn under the cover, each opening at its full size. */}
            {photo.photos.length > 1 && (
              <ul className="reveal-stagger mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="صور المشروع">
                {photo.photos.slice(1).map((url, i) => (
                  <li key={`${url}-${i}`}>
                    <a href={safeImageUrl(url)} target="_blank" rel="noopener noreferrer" className="group block overflow-hidden rounded-2xl bg-tint shadow-[var(--shadow-inset-light),var(--shadow-soft)]">
                      <Image
                        src={safeImageUrl(url)}
                        alt={`${photo.title || "صورة عمل"} — ${i + 2}`}
                        width={480}
                        height={360}
                        className="aspect-[4/3] w-full object-cover transition-transform duration-slow ease-[var(--ease-emphasized)] group-hover:scale-[1.06]"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* A lit card, not glass: a blur would make it the containing block of the save and report menus. */}
          <div className="rise-in rounded-[var(--radius-hero)] border border-card-edge bg-card p-6 shadow-[var(--shadow-inset-light),var(--shadow-raised)] [--i:1] sm:p-7 lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">
            {photo.title && (
              <h1 className="text-balance text-h2 font-extrabold">{photo.title}</h1>
            )}
            {photo.note && (
              <p className="mt-4 whitespace-pre-line leading-relaxed text-ink-muted">
                {photo.note}
              </p>
            )}

            <Link
              href={photo.maker.href}
              spinner={false}
              className="lift group mt-6 flex items-center gap-4 rounded-2xl border border-card-edge bg-ground p-4"
            >
              <Image
                src={safeImageUrl(photo.maker.imageUrl)}
                alt=""
                width={64}
                height={64}
                className="size-14 shrink-0 rounded-2xl bg-tint object-cover ring-2 ring-surface shadow-raised"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-ink-faint">نفّذها</p>
                <p className="mt-0.5 flex items-center gap-1.5 truncate font-bold">
                  {photo.maker.name}
                  {photo.maker.verified && <VerifiedBadge />}
                </p>
                {photo.maker.place && (
                  <p className="truncate text-sm text-ink-muted">
                    {photo.maker.place}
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

            {/* Client-gated on the sign-in cookie, so this page stays a shared
                hourly render and a crawler never loads the Firebase SDK. */}
            {toSave && (
              <div className="mt-2.5">
                <SaveToIdeabook photo={toSave} />
              </div>
            )}

            {/* The report menu of the build's sign-in, by what it names: the maker's account on the new backend,
                looked up by their address when a report or a block needs it (W-10a); the phone on Firebase. */}
            {signIn === "api"
              ? photo.apiReportKey && (
                <ReportOrBlock
                  subject={{ slug: photo.apiReportKey.makerSlug }}
                  kind="ideaPhoto"
                  contentId={photo.apiReportKey.photoId}
                  contentSummary={photo.apiReportKey.summary}
                />
              )
              : photo.reportKey && (
                <ModerationMenu
                  reportedPhone={photo.reportKey.makerPhone}
                  kind="ideaPhoto"
                  contentId={photo.reportKey.photoId}
                  contentSummary={photo.title || photo.note.slice(0, 200)}
                />
              )}
          </div>
        </div>
      </Container>

      {more.length > 0 && (
        <Section
          tone="ground"
          eyebrow="من نفس المقاول"
          title="أعمال أخرى"
          href={photo.maker.href}
          hrefLabel="زيارة الملف"
        >
          <ul className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
            {more.map((p, i) => (
              <IdeaTile key={p.href} photo={p} index={i} />
            ))}
          </ul>
        </Section>
      )}
    </main>
  );
}
