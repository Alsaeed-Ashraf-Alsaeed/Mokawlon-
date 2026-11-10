// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound, permanentRedirect } from "next/navigation";
import { loadRequestPage } from "@/lib/data/requestPage";
import { signInFrom } from "@/lib/auth/signInMode";
import { STATUS_LABEL } from "@/lib/models/askedService";
import { agoLabel } from "@/lib/models/time";
import { metaDescription, pageActions, posterRatingLabel, type RequestDetailView } from "@/lib/models/requestDetail";
import { decodeSegment, safeImageUrl } from "@/lib/safe";
import { BumpRequestViews } from "@/components/BumpRequestViews";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { READINESS_LABEL } from "@/lib/models/completeness";
import { CtaBand } from "@/components/layout/CtaBand";
import { OfferForm } from "@/components/OfferForm";
import { ContractorsOnly } from "@/components/ContractorsOnly";
import { SaveToggle } from "@/components/SaveToggle";
import { ownedItemId } from "@/lib/models/saved";
import { ModerationMenu } from "@/components/ModerationMenu";
import { ReportOrBlock } from "@/components/ReportOrBlock";
import { ModeratorTakedown } from "@/components/ModeratorTakedown";
import { HiddenFromOwner } from "@/components/HiddenFromOwner";
import { PlanEntry } from "@/components/PlanEntry";
import { RateCustomerCard } from "@/components/RateCustomerCard";
import { MyOfferVisit } from "@/components/MyOfferVisit";
import { DetailSection, RequestDescription } from "@/components/RequestDescription";
import { PosterReviews } from "@/components/PosterReviews";

// A page rendered while its project was open keeps that render — the access notes included — for up to
// these fifteen minutes after the project closes, when only its parties read them (the owner, 4 October
// 2026). Accepted, and recorded in YOUR-STEPS: they were public until the close, and the page drops
// them at its next render (rev, OC-3).
export const revalidate = 900;

type Params = { params: Promise<{ slug: string }> };

/**
 * Memoised for the request.
 *
 * `generateMetadata` and the page component both need this, and Next dedupes `fetch` but
 * neither Firestore Admin SDK calls nor Postgres queries — so without `cache()` every
 * render of this route pays for the read twice. React's cache is per-request, so two
 * visitors still get their own read.
 *
 * It reads a `RequestDetailView` and nothing else (7b): both databases map into that shape,
 * and `requestPage.ts` decides which one answers.
 *
 * Both callers pass the segment DECODED, once (`slugOf`). Next hands the page its param still
 * percent-encoded and `generateMetadata` its param decoded, so with the raw param the page
 * looked up '%D8%B3…' and drew «الصفحة غير موجودة» for every Arabic slug on the new backend,
 * under the project's own title from the metadata's lookup, and the two lookups were two reads
 * (the W-2q review's H1). Firebase's addresses are ASCII, and its parser decodes again, which
 * changes nothing: no slug or date carries a `%`.
 */
const load = cache(async (slug: string) => loadRequestPage(slug));
const slugOf = async (params: Params["params"]) => decodeSegment((await params).slug);

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const found = await load(await slugOf(params));
  // A redirect is not a page either: it must not put the destination's title in a tab.
  if (found.kind !== "page") return { title: "طلب غير موجود", robots: { index: false } };
  const request = found.view;

  // A city-less request gets a title and description that simply omit the city, rather than
  // the placeholder the page renders: "طلب — مدينة غير محددة" is a worse search result than
  // the title on its own.
  const city = request.city;
  return {
    title: city ? `${request.title} — ${city}` : request.title,
    // The brief itself, public since 0316 — the owner wants it in search results — and the
    // generic sentence for a project that has none.
    description: metaDescription(request),
    // The view's own path, exactly as `sitemap.ts` builds it. Taken from the raw route
    // param instead, the two spellings of the same URL drift — the sitemap escaped the
    // colons and this did not — and a canonical that does not match the sitemap's URL is a
    // canonical nobody asked for.
    alternates: { canonical: request.canonicalPath },
    // A closed project is a page nobody can act on. It stays reachable, because a link to it
    // should not rot, but it does not belong in an index of live work.
    robots: request.status === "open" ? undefined : { index: false },
  };
}

export default async function RequestPage({ params }: Params) {
  const found = await load(await slugOf(params));
  // An address that is not the request's own — an old `/requests/{date}` URL, a uuid — is a
  // permanent redirect in postgres mode; a request awaiting review or turned down has no
  // public page on either database (`requestPage.ts`).
  if (found.kind === "redirect") permanentRedirect(found.to);
  if (found.kind === "missing") notFound();
  const request = found.view;

  const budget = request.budget;
  const brief = request.brief;
  const readiness = request.readiness;
  const posted = agoLabel(request.postedAt);
  const open = request.status === "open";
  // Which of the page's Firestore-writing widgets this view can support (7b).
  const signIn = signInFrom(process.env);
  const actions = pageActions(request, signIn);
  // What the offer form files against: the project's id on the new backend (W-2s), Firebase's number and date otherwise.
  const offerAt =
    signIn === "api"
      ? { customerPhone: "", serviceDate: request.quoteKey ?? "" }
      : { customerPhone: request.writeKey?.customerPhone ?? "", serviceDate: request.writeKey?.date ?? "" };
  // What the save toggle saves and the view counter counts: the project's id on the new backend (W-2u, W-2x),
  // Firebase's `customerPhone|date` otherwise.
  const itemId =
    signIn === "api"
      ? request.quoteKey
      : request.writeKey && ownedItemId(request.writeKey.customerPhone, request.writeKey.date);

  // No structured data here on purpose. The nearest schema.org type is
  // `JobPosting`, which means employment — a salary, an employer, a hiring
  // organisation. Marking a request for building work as one would put this
  // site into Google's job listings with fabricated employment terms, which is
  // both a rich-results violation and a lie about what the page is.

  return (
    <main>
      {/* In a Firebase build every widget below writes Firestore by {customerPhone}/{date},
          which a Postgres page has no key for and must not gain (7b, `requestDetail.ts`); in
          a build for the new backend the view counter, the save and the offer are the API's,
          by the project's id. `pageActions` is where that decision lives. */}
      {actions.countView && itemId && <BumpRequestViews requestKey={itemId} />}

      <PageHero
        crumbs={[
          { label: "الرئيسية", href: "/" },
          { label: "طلبات المشاريع", href: "/requests" },
          { label: request.place },
        ]}
        eyebrow={
          <>
            طلب مشروع
            {/* Urgency only while open, as on the card and in the app. */}
            {request.isUrgent && open && (
              <span className="ms-2 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold tracking-normal text-white">
                عاجل
              </span>
            )}
          </>
        }
        title={request.title}
        meta={
          <>
            <span>{request.place}</span>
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
          {/* «مراحل المشروع والدفعات», the app's PlanEntryCard, for the project's two parties alone: once a contractor
              is hired there is a schedule to agree on, and a plan notice opens this page for both. Who is looking is
              asked in the browser (the page is one cached page for everybody); a guest is asked nothing. */}
          {signIn === "api" && request.quoteKey && (request.status === "inProgress" || request.status === "completed") && (
            <PlanEntry requestId={request.quoteKey} />
          )}
          {/* «قيّم العميل», the app's C2 card: the hired contractor rates the customer once the project is done or
              cancelled (a cancelled hire's status is `closed`; D2 also gives the hired contractor the cancel time, 0390, which
              the site, paused until the app ships, does not draw). Asked in the browser, of the approved contractor alone. */}
          {signIn === "api" && request.quoteKey && (request.status === "completed" || request.status === "closed") && (
            <RateCustomerCard requestId={request.quoteKey} status={request.status} />
          )}
          {/* The description, to every visitor (0316): the same text on the shared page that
              `revalidate` serves to all of them. */}
          <RequestDescription details={request.details} />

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

          {request.trades.length > 0 && (
            <DetailSection title="التخصصات المطلوبة">
              <ul className="flex flex-wrap gap-2">
                {request.trades.map((s) => (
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

          <Gallery title="صور الموقع" images={request.sitePhotos} alt="صورة من موقع المشروع" />
          <Gallery
            title="صور للتصميم المطلوب"
            images={request.inspirationPhotos}
            alt="صورة مرجعية للتصميم المطلوب"
          />

          {/* G2's list (0391): the customer's ratings as a customer, each a rate and a comment, to everyone — on a
              Postgres page, where the panel's average comes from; never who wrote them. */}
          {request.posterReviews && request.quoteKey && (
            <PosterReviews projectId={request.quoteKey} list={request.posterReviews} />
          )}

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
              <Fact label="المدينة" value={request.place} />
              {/* The poster's first name, on a Postgres page (0318). */}
              {request.poster && <Fact label="صاحب الطلب" value={request.poster} />}
              {/* G2 (0382): the customer's stars as a customer, to everyone — never who they are. */}
              {request.posterRating && <Fact label="تقييم صاحب الطلب" value={posterRatingLabel(request.posterRating)} />}
              {posted && <Fact label="نُشر" value={posted} />}
              {budget && <Fact label="الميزانية" value={budget} accent />}
              <Fact label="الحالة" value={STATUS_LABEL[request.status]} />
              <Fact
                label="اكتمال الطلب"
                value={readiness === null ? "—" : READINESS_LABEL[readiness]}
                accent={readiness === "quotable"}
              />
              {request.views > 0 && <Fact label="المشاهدات" value={`${request.views}`} />}
              {request.applicationsCount > 0 && (
                <Fact label="العروض المقدمة" value={`${request.applicationsCount}`} />
              )}
            </dl>
            {actions.save && itemId && (
              <div className="mt-5 flex gap-2.5">
                <SaveToggle kind="savedRequests" itemId={itemId} />
              </div>
            )}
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
          {/* A contractor's panel while it takes offers: away from a signed-in customer and from the project's own
              customer once their browser has asked (`ContractorsOnly`), as the app shows the bid section to
              contractors only. */}
          <ContractorsOnly active={actions.offer} requestId={request.quoteKey ?? null}>
          <div className="panel mt-5 overflow-hidden">
            <div className="band-deep p-6">
              {actions.offer ? (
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
                    customerPhone={offerAt.customerPhone}
                    serviceDate={offerAt.serviceDate}
                    customerName={request.customerName ?? ""}
                    projectSummary={request.details.slice(0, 140)}
                    projectLocation={request.city ?? ""}
                    slug={request.canonicalPath.split("/").pop() ?? ""}
                  />
                </>
              ) : (
                <>
                  <h2 className="text-h3 font-bold text-white">
                    {open ? "قدّم عرضك من التطبيق" : "هذا الطلب لم يعد يستقبل عروضاً"}
                  </h2>
                  {/* المعاينة under the contractor's own quote once the project takes no offers, as the app keeps it:
                      a hire under way still has a visit to arrange. Asked in the browser; a guest is asked nothing. */}
                  {signIn === "api" && request.quoteKey && (request.status === "inProgress" || request.status === "closed") && (
                    <MyOfferVisit requestId={request.quoteKey} status={request.status} />
                  )}
                  <p className="mt-3 text-sm leading-relaxed text-white/70">
                    {open
                      ? "العروض تُقدَّم من تطبيق مقاولون في الوقت الحالي."
                      : "تصفح الطلبات المفتوحة، أو انشر طلبك أنت."}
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
          </ContractorsOnly>
          {actions.report && request.writeKey && (
            <ModerationMenu
              reportedPhone={request.writeKey.customerPhone}
              kind="askedService"
              contentId={request.writeKey.date}
              contentSummary={request.details.slice(0, 200)}
            />
          )}
          {/* The new backend's «إبلاغ» and «حظر» by the content's id (O1b, M2b): the page names nobody, the server finds whom. */}
          {signIn === "api" && request.quoteKey && (
            <HiddenFromOwner owned={{ requestId: request.quoteKey }}>
              <ReportOrBlock subject={{ content: { kind: "request", id: request.quoteKey } }} />
            </HiddenFromOwner>
          )}
          {/* G3: a listed moderator's «إخفاء المحتوى» — the review's rejection, the record kept while the project is open; a hired one is refused by request_review (owner, 6 Nov). */}
          {signIn === "api" && request.quoteKey && request.status === "open" && <ModeratorTakedown kind="request" id={request.quoteKey} />}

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
