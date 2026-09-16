// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound } from "next/navigation";
import { getRequestByDate } from "@/lib/data/requests";
import {
  budgetLabel,
  locationLabel,
  awaitingReview,
  parseRequestSlug,
  requestSlugFor,
  postedLabel,
  requestTitle,
  scopeOf,
  specOf,
  STATUS_LABEL,
  type AskedServiceModel,
} from "@/lib/models/askedService";
import { safeImageUrl } from "@/lib/safe";
import { BumpRequestViews } from "@/components/BumpRequestViews";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { READINESS_LABEL, requestCompleteness } from "@/lib/models/completeness";
import { PROJECT_SCOPE_LABEL, sectionsFor } from "@/lib/generated/projectSchema";
import { CtaBand } from "@/components/layout/CtaBand";
import { OfferForm } from "@/components/OfferForm";
import { SaveToggle } from "@/components/SaveToggle";
import { ownedItemId } from "@/lib/models/saved";
import { ModerationMenu } from "@/components/ModerationMenu";

export const revalidate = 900;

type Params = { params: Promise<{ slug: string }> };

/**
 * Memoised for the request.
 *
 * `generateMetadata` and the page component both need this, and Next dedupes
 * `fetch` but not Firestore Admin SDK calls — so without `cache()` every render
 * of this route pays for the read twice. React's cache is per-request, so two
 * visitors still get their own read.
 */
const load = cache(async (slug: string): Promise<AskedServiceModel | null> => {
  const date = parseRequestSlug(slug);
  if (!date) return null;
  return getRequestByDate(date);
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const request = await load(slug);
  if (!request) return { title: "طلب غير موجود", robots: { index: false } };

  const title = requestTitle(request);
  // A city-less request gets a title and description that simply omit the city,
  // rather than the placeholder [locationLabel] renders on the page: "طلب —
  // مدينة غير محددة" is a worse search result than the title on its own.
  const city = request.location.trim();
  return {
    title: city ? `${title} — ${city}` : title,
    description:
      request.serviceDetails.slice(0, 155) ||
      (city
        ? `مشروع في ${city} يبحث صاحبه عن مقاول لتنفيذه.`
        : "مشروع يبحث صاحبه عن مقاول لتنفيذه."),
    // Built through `requestSlugFor`, exactly as `sitemap.ts` builds it. Taken
    // from the raw route param instead, the two spellings of the same URL drift
    // — the sitemap escaped the colons and this did not — and a canonical that
    // does not match the URL in the sitemap is a canonical nobody asked for.
    alternates: { canonical: `/requests/${requestSlugFor(request.date)}` },
    // A closed project is a page nobody can act on. It stays reachable, because
    // a link to it should not rot, but it does not belong in an index of live
    // work.
    robots: request.status === "open" ? undefined : { index: false },
  };
}

export default async function RequestPage({ params }: Params) {
  const { slug } = await params;
  const request = await load(slug);
  if (!request) notFound();
  // A project waiting on an admin, or turned down by one, has no public page.
  // The board already excludes it; without this the URL — which is only the
  // date, and so guessable — would still render the description, the photos and
  // the budget of something nobody has reviewed. 404 rather than a notice: to
  // everyone but its owner it does not exist yet, and its owner reads it on
  // «طلباتي».
  if (awaitingReview(request.status)) notFound();

  const budget = budgetLabel(request);

  // Rendered from the catalogue, never by iterating the stored map: a key
  // written by a newer build must show as nothing rather than as a latin
  // identifier on a public page, and an answer whose question this build no
  // longer asks is not a fact about this request any more.
  const spec = specOf(request);
  const brief = spec
    ? {
        typeLabel: spec.label,
        scopeLabel: PROJECT_SCOPE_LABEL[scopeOf(request)],
        sections: sectionsFor(spec, scopeOf(request))
          .map((section) => ({
            title: section.title,
            rows: section.fields
              .map((f) => ({ label: f.label, value: answerText(request.specs[f.key], f.unit) }))
              .filter((r) => r.value !== ""),
          }))
          .filter((section) => section.rows.length > 0),
      }
    : null;
  const readiness = requestCompleteness(request);
  const posted = postedLabel(request);
  const open = request.status === "open";

  // No structured data here on purpose. The nearest schema.org type is
  // `JobPosting`, which means employment — a salary, an employer, a hiring
  // organisation. Marking a request for building work as one would put this
  // site into Google's job listings with fabricated employment terms, which is
  // both a rich-results violation and a lie about what the page is.

  return (
    <main>
      <BumpRequestViews customerPhone={request.customerPhone} date={request.date} />

      <PageHero
        crumbs={[
          { label: "الرئيسية", href: "/" },
          { label: "طلبات المشاريع", href: "/requests" },
          { label: locationLabel(request) },
        ]}
        eyebrow={
          <>
            طلب مشروع
            {request.isUrgent && (
              <span className="ms-2 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold tracking-normal text-white">
                عاجل
              </span>
            )}
          </>
        }
        title={requestTitle(request)}
        meta={
          <>
            <span>{locationLabel(request)}</span>
            {posted && <span>{posted}</span>}
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                open ? "bg-accent text-white" : "bg-black/5 text-ink-muted"
              }`}
            >
              {STATUS_LABEL[request.status]}
            </span>
          </>
        }
        action={
          open ? (
            <Link href="/contractors" className="btn btn-primary">
              تصفح المقاولين
            </Link>
          ) : (
            <Link href="/requests" className="btn btn-outline">
              الطلبات المفتوحة
            </Link>
          )
        }
      />

      <Container className="grid gap-10 pb-[var(--section-y)] pt-11 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-9">
          {request.serviceDetails && (
            <DetailSection title="تفاصيل المشروع">
              <p className="whitespace-pre-line text-lede leading-relaxed text-ink-muted">
                {request.serviceDetails}
              </p>
            </DetailSection>
          )}

          {brief && (
            <DetailSection title="مواصفات المشروع">
              <p className="mb-4 text-sm text-ink-faint">
                {brief.typeLabel} · {brief.scopeLabel}
              </p>
              <div className="space-y-6">
                {brief.sections.map((section) => (
                  <div key={section.title}>
                    <h3 className="mb-2 text-sm font-bold text-ink-muted">
                      {section.title}
                    </h3>
                    <dl className="grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
                      {section.rows.map((row) => (
                        <div key={row.label} className="flex justify-between gap-4 border-b border-line/60 py-1.5">
                          <dt className="text-sm text-ink-faint">{row.label}</dt>
                          <dd className="text-sm font-medium text-ink">{row.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>
            </DetailSection>
          )}

          {request.services.length > 0 && (
            <DetailSection title="التخصصات المطلوبة">
              <ul className="flex flex-wrap gap-2">
                {request.services.map((s) => (
                  <li key={s}>
                    <Link
                      href={`/contractors?service=${encodeURIComponent(s)}`}
                      spinner={false}
                      className="lift inline-block rounded-full border border-card-edge bg-card px-3.5 py-1.5 text-sm font-medium text-accent shadow-soft"
                    >
                      {s}
                    </Link>
                  </li>
                ))}
              </ul>
            </DetailSection>
          )}

          <Gallery title="صور الموقع" images={request.images} alt="صورة من موقع المشروع" />
          <Gallery
            title="صور للتصميم المطلوب"
            images={request.inspirationImages}
            alt="صورة مرجعية للتصميم المطلوب"
          />

          {/*
            THE MAPS PIN IS NOT PUBLISHED, and its absence is the decision.

            This rendered `request.locationUrl` as «موقع المشروع على الخريطة» on a
            page that is INDEXABLE while the request is open (see `robots` in
            `generateMetadata` above, with `revalidate = 900`). So an open request
            got a crawlable page carrying a maps link to the home of the person
            who posted it.

            A REQUEST'S LOCATION IS A PERSON'S, NOT A PRODUCT'S.
            `backend/core/src/request-detail.ts:7-17` argues it at length and gives
            the opposite answer to the property board on purpose: a villa's pin IS
            the advert and a buyer cannot evaluate it without one, while «أحتاج
            سباك» is somebody asking a stranger to come to where they live. Core's
            `RequestDetail` has no `locationUrl`, `request_board` excludes it, and
            the comment says in terms that this is "not an oversight to be
            corrected".

            The city and the district stay — enough for a contractor to judge
            whether the job is near them, which is what the field is for. What is
            gone is the precise point. (`mokawlon-e6`, sweeping the webapp's
            columns against core's.)

            THE FIELD IS STILL LOADED AND STILL SCORED: `askedService.ts:213`
            populates it and `completeness.ts:198` counts it toward a request
            looking complete. Neither is touched here — a customer entering a pin
            so a hired contractor can find them is reasonable, and the party who
            has been hired is not the party this page shows it to. Whether the
            pin should reach an approved contractor is a Phase D question about
            `RequestParty`, not a reason to keep publishing it to everybody.
          */}
        </div>

        <aside className="lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">
          <div className="panel p-6 shadow-lift">
            <h2 className="text-sm font-bold text-ink-faint">تفاصيل الطلب</h2>
            <dl className="mt-4 divide-y divide-line/60">
              <Fact label="المدينة" value={locationLabel(request)} />
              {posted && <Fact label="نُشر" value={posted} />}
              {budget && <Fact label="الميزانية" value={budget} accent />}
              <Fact label="الحالة" value={STATUS_LABEL[request.status]} />
              <Fact
                label="اكتمال الطلب"
                value={READINESS_LABEL[readiness.readiness]}
                accent={readiness.readiness === "quotable"}
              />
              {request.views > 0 && <Fact label="المشاهدات" value={`${request.views}`} />}
              {request.applicationsCount > 0 && (
                <Fact label="العروض المقدمة" value={`${request.applicationsCount}`} />
              )}
            </dl>
            <div className="mt-5 flex gap-2.5">
              <SaveToggle
                kind="savedRequests"
                itemId={ownedItemId(request.customerPhone, request.date)}
              />
            </div>
          </div>

          {/*
            The customer's phone number is deliberately not on this page.

            It is on the document, and the app shows it to contractors who have
            signed in — but this page is public and indexed, and publishing a
            private individual's mobile number on it hands every scraper in the
            world a list of people who just announced they are about to spend
            money. Offers go through the app, where the contractor is an
            identified account and the customer can turn the request off.
          */}
          <div className="panel mt-5 overflow-hidden">
            <div className="band-deep p-6">
              {open ? (
                <>
                  <h2 className="text-h3 font-bold text-white">
                    تنفّذ هذا النوع من الأعمال؟
                  </h2>
                  {/* The offer form itself, not a pointer to the app. This
                      panel used to say "قدّم عرض سعرك من داخل تطبيق مقاولون"
                      and stop there, which made /me/offers a list of things
                      the site could not create and left the bid-defaults panel
                      in /me/settings wired to nothing. */}
                  <OfferForm
                    customerPhone={request.customerPhone}
                    serviceDate={request.date}
                    customerName={request.customerName}
                    projectSummary={request.serviceDetails.slice(0, 140)}
                    projectLocation={request.location}
                    slug={requestSlugFor(request.date)}
                  />
                </>
              ) : (
                <>
                  <h2 className="text-h3 font-bold text-white">
                    هذا الطلب لم يعد يستقبل عروضاً
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-white/70">
                    تصفح الطلبات المفتوحة، أو انشر طلبك أنت.
                  </p>
                  <Link
                    href="/requests"
                    className="btn mt-6 w-full bg-white text-accent-strong hover:bg-tint"
                  >
                    الطلبات المفتوحة
                  </Link>
                </>
              )}
            </div>
          </div>
          <ModerationMenu
            reportedPhone={request.customerPhone}
            kind="askedService"
            contentId={request.date}
            contentSummary={request.serviceDetails.slice(0, 200)}
          />

        </aside>
      </Container>

      <CtaBand
        eyebrow="عندك مشروع مثل هذا؟"
        title="انشر طلبك، وخلّ العروض تجيك"
        body="اشرح مشروعك مرة واحدة، ويصلك عروض أسعار من مقاولين في مدينتك — مجاناً ودون وسيط."
        primary={{ href: "/request-quote", label: "اطلب عروض أسعار" }}
        secondary={{ href: "/requests", label: "تصفح الطلبات" }}
      />
    </main>
  );
}

/** One block of the request body: a heading, a rule, and the content. */
function DetailSection({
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

function Fact({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2.5">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className={`font-bold ${accent ? "text-accent" : "text-ink"}`}>{value}</dd>
    </div>
  );
}

function Gallery({
  title,
  images,
  alt,
}: {
  title: string;
  images: string[];
  alt: string;
}) {
  if (images.length === 0) return null;
  return (
    <DetailSection title={title}>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {images.map((src, i) => (
          <li key={`${src}:${i}`} className="rise-in" style={{ "--i": i } as React.CSSProperties}>
            <Image
              src={safeImageUrl(src)}
              alt={alt}
              width={600}
              height={450}
              className="aspect-[4/3] w-full rounded-2xl bg-tint object-cover"
            />
          </li>
        ))}
      </ul>
    </DetailSection>
  );
}

/** One stored answer as a reader sees it, or "" when it was never given. */
function answerText(value: unknown, unit?: string): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "boolean") return value ? "نعم" : "لا";
  if (Array.isArray(value)) {
    const parts = value.filter((v): v is string => typeof v === "string");
    return parts.length > 0 ? parts.join("، ") : "";
  }
  const text = String(value).trim();
  if (text === "") return "";
  return unit ? `${text} ${unit}` : text;
}
